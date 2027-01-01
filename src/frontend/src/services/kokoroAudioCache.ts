interface CachedAudio {
  key: string;
  audio: Blob;
  lastUsedAt: number;
}

const DATABASE_NAME = 'lumenread-kokoro-audio';
const DATABASE_VERSION = 1;
const STORE_NAME = 'sentences';
const CACHE_LIMIT = 120;
const CACHE_BYTE_LIMIT = 128 * 1024 * 1024;
const MODEL_CACHE_VERSION = 'sherpa-kokoro-v1';

let databasePromise: Promise<IDBDatabase | null> | null = null;

async function makeCacheKey(text: string, voiceId: string, speed: number): Promise<string> {
  const input = `${MODEL_CACHE_VERSION}|${voiceId}|${speed.toFixed(2)}|${text.trim()}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);

  databasePromise = new Promise((resolve) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return databasePromise;
}

export async function isPreparedKokoroCacheAvailable(): Promise<boolean> {
  return (await openDatabase()) !== null;
}

export async function getPreparedKokoroAudio(
  text: string,
  voiceId: string,
  speed: number,
): Promise<Blob | null> {
  try {
    const database = await openDatabase();
    if (!database) return null;
    const key = await makeCacheKey(text, voiceId, speed);

    return await new Promise((resolve) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      let audio: Blob | null = null;
      const request = store.get(key);
      request.onsuccess = () => {
        const cached = request.result as CachedAudio | undefined;
        if (cached?.audio instanceof Blob) {
          audio = cached.audio;
          store.put({ ...cached, lastUsedAt: Date.now() } satisfies CachedAudio);
        }
      };
      transaction.oncomplete = () => resolve(audio);
      transaction.onerror = () => resolve(null);
      transaction.onabort = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function storePreparedKokoroAudio(
  text: string,
  voiceId: string,
  speed: number,
  audio: Blob,
): Promise<boolean> {
  try {
    const database = await openDatabase();
    if (!database) return false;
    const key = await makeCacheKey(text, voiceId, speed);

    return await new Promise<boolean>((resolve) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.put({ key, audio, lastUsedAt: Date.now() } satisfies CachedAudio);
      const allRequest = store.getAll() as IDBRequest<CachedAudio[]>;
      allRequest.onsuccess = () => {
        const oldestFirst = allRequest.result.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
        let retainedCount = oldestFirst.length;
        let retainedBytes = oldestFirst.reduce((total, entry) => total + entry.audio.size, 0);
        for (const entry of oldestFirst) {
          if (retainedCount <= CACHE_LIMIT && retainedBytes <= CACHE_BYTE_LIMIT) break;
          store.delete(entry.key);
          retainedCount--;
          retainedBytes -= entry.audio.size;
        }
      };
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    });
  } catch {
    // Audio caching is an optimization; synthesis remains available when IndexedDB is blocked.
    return false;
  }
}
