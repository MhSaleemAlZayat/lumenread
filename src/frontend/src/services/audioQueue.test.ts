import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioQueueController } from './audioQueue';
import type { PageSentence } from '../types/reader';

function makeSentence(index: number, text: string): PageSentence {
  return {
    id: `p1-s${index}`,
    pageNumber: 1,
    sentenceIndex: index,
    text,
    language: 'en',
    boxes: [{ x: 0.1, y: 0.1 * index, width: 0.5, height: 0.05 }],
  };
}

class FakeAudio {
  playbackRate = 1;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused = false;

  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }
}

describe('AudioQueueController', () => {
  const revokedUrls: string[] = [];
  let urlCounter = 0;

  beforeEach(() => {
    revokedUrls.length = 0;
    urlCounter = 0;
    vi.stubGlobal('Audio', FakeAudio);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mock-${++urlCounter}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revokedUrls.push(url);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('prefetches the next 2 sentences while playing the current sentence', async () => {
    const requested: string[] = [];
    const synthesize = vi.fn(async (text: string) => {
      requested.push(text);
      return new Blob(['wav'], { type: 'audio/wav' });
    });

    const activeIds: string[] = [];
    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: (s) => activeIds.push(s.id),
        onPlaybackStateChange: () => {},
        onError: () => {},
      },
      synthesize,
    );

    queue.setSentences([
      makeSentence(0, 'Sentence zero.'),
      makeSentence(1, 'Sentence one.'),
      makeSentence(2, 'Sentence two.'),
      makeSentence(3, 'Sentence three.'),
    ]);
    queue.setVoice('kokoro_af_heart');

    await queue.playFromIndex(0);

    expect(activeIds).toEqual(['p1-s0']);
    // Current (0) + lookahead 2 (1, 2) requested; sentence 3 not yet requested
    expect(requested).toEqual(['Sentence zero.', 'Sentence one.', 'Sentence two.']);

    queue.dispose();
    expect(revokedUrls.length).toBeGreaterThanOrEqual(3);
  });

  it('aborts in-flight synthesis requests when stopping', async () => {
    let capturedSignal: AbortSignal | null = null;
    const synthesize = vi.fn(
      (_text: string, _voiceId: string, _speed: number, signal: AbortSignal) =>
        new Promise<Blob>((_resolve, reject) => {
          capturedSignal = signal;
          signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: () => {},
        onPlaybackStateChange: () => {},
        onError: () => {},
      },
      synthesize,
    );

    queue.setSentences([makeSentence(0, 'First sentence.')]);
    queue.setVoice('kokoro_af_heart');

    const playPromise = queue.playFromIndex(0);
    queue.stop();
    await playPromise;

    expect(capturedSignal).not.toBeNull();
    expect(capturedSignal!.aborted).toBe(true);
  });
});
