import { beforeEach, describe, expect, it, vi } from 'vitest';

const cacheMocks = vi.hoisted(() => ({
  getPreparedKokoroAudio: vi.fn<(...args: unknown[]) => Promise<Blob | null>>(),
  isPreparedKokoroCacheAvailable: vi.fn<() => Promise<boolean>>(),
  storePreparedKokoroAudio: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
}));

vi.mock('./kokoroAudioCache', () => cacheMocks);

import { prepareKokoroAudio, synthesizeSentence } from './ttsApi';

describe('Kokoro prepared audio', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    cacheMocks.getPreparedKokoroAudio.mockResolvedValue(null);
    cacheMocks.isPreparedKokoroCacheAvailable.mockResolvedValue(true);
    cacheMocks.storePreparedKokoroAudio.mockResolvedValue(true);
  });

  it('returns a prepared local sentence without sending another synthesis request', async () => {
    const cached = new Blob(['prepared wav'], { type: 'audio/wav' });
    cacheMocks.getPreparedKokoroAudio.mockResolvedValueOnce(cached);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await synthesizeSentence('Already ready.', 'kokoro_af_bella', 1.0);

    expect(result).toBe(cached);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prepares sentences sequentially and reports each completed sentence', async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob(['wav'], { type: 'audio/wav' })));
    vi.stubGlobal('fetch', fetchMock);
    const progress = vi.fn();
    const controller = new AbortController();

    await prepareKokoroAudio(
      ['First sentence.', 'Second sentence.'],
      'kokoro_af_bella',
      1.0,
      controller.signal,
      progress,
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cacheMocks.storePreparedKokoroAudio).toHaveBeenCalledTimes(2);
    expect(progress.mock.calls).toEqual([[1, 2], [2, 2]]);
  });

  it('does not start preparation when browser audio storage is unavailable', async () => {
    cacheMocks.isPreparedKokoroCacheAvailable.mockResolvedValue(false);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      prepareKokoroAudio(['Sentence.'], 'kokoro_af_bella', 1.0, new AbortController().signal, vi.fn()),
    ).rejects.toThrow('Local prepared audio storage is unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not report a sentence prepared when IndexedDB cannot store its audio', async () => {
    cacheMocks.storePreparedKokoroAudio.mockResolvedValue(false);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['wav']))));

    await expect(
      prepareKokoroAudio(['Sentence.'], 'kokoro_af_bella', 1.0, new AbortController().signal, vi.fn()),
    ).rejects.toThrow('Prepared Kokoro audio could not be saved locally');
  });
});
