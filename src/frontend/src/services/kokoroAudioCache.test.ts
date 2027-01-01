import { indexedDB } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPreparedKokoroAudio,
  isPreparedKokoroCacheAvailable,
  storePreparedKokoroAudio,
} from './kokoroAudioCache';

describe('Kokoro audio cache', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', indexedDB);
  });

  it('persists audio locally and matches text, voice, and speed', async () => {
    const audio = new Blob(['prepared wav bytes'], { type: 'audio/wav' });
    await storePreparedKokoroAudio('Prepared sentence.', 'kokoro_af_bella', 1.0, audio);

    expect(await isPreparedKokoroCacheAvailable()).toBe(true);
    expect(await getPreparedKokoroAudio('Prepared sentence.', 'kokoro_af_bella', 1.0)).toEqual(audio);
    expect(await getPreparedKokoroAudio('Prepared sentence.', 'kokoro_af_bella', 1.2)).toBeNull();
    expect(await getPreparedKokoroAudio('Prepared sentence.', 'kokoro_af_heart', 1.0)).toBeNull();
    expect(await getPreparedKokoroAudio('Different sentence.', 'kokoro_af_bella', 1.0)).toBeNull();
  });
});
