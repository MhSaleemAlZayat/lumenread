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
  static latest: FakeAudio | null = null;
  playbackRate = 1;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused = false;

  constructor() {
    FakeAudio.latest = this;
  }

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

  it('rewinds 1 sentence after a 5+ minute pause, but resumes in place after a short pause', async () => {
    let clock = 1_000_000;
    const synthesize = vi.fn(async () => new Blob(['wav'], { type: 'audio/wav' }));
    const activeIds: string[] = [];

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: (s) => activeIds.push(s.id),
        onPlaybackStateChange: () => {},
        onError: () => {},
      },
      synthesize,
      { contextRewindEnabled: true, rewindSentences: 1, rewindThresholdMs: 300_000, now: () => clock },
    );

    queue.setSentences([
      makeSentence(0, 'Zero.'),
      makeSentence(1, 'One.'),
      makeSentence(2, 'Two.'),
    ]);
    queue.setVoice('en_US-amy-medium');

    await queue.playFromIndex(2);
    expect(activeIds).toEqual(['p1-s2']);

    // Short pause (10 seconds): should resume without rewinding
    queue.pause();
    clock += 10_000;
    queue.togglePlayPause();
    expect(activeIds).toEqual(['p1-s2']);

    // Long pause (6 minutes): should rewind to sentence 1
    queue.pause();
    clock += 360_000;
    queue.togglePlayPause();
    await Promise.resolve();
    expect(activeIds[activeIds.length - 1]).toBe('p1-s1');

    queue.dispose();
  });

  it('pauses gracefully after the active sentence finishes when requested', async () => {
    const synthesize = vi.fn(async () => new Blob(['wav'], { type: 'audio/wav' }));
    let playing = false;
    let gracefulFired = false;

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: () => {},
        onPlaybackStateChange: (p) => {
          playing = p;
        },
        onError: () => {},
      },
      synthesize,
    );

    queue.setSentences([makeSentence(0, 'First.'), makeSentence(1, 'Second.')]);
    queue.setVoice('en_US-amy-medium');

    await queue.playFromIndex(0);
    expect(playing).toBe(true);

    queue.requestPauseAfterCurrentSentence(() => {
      gracefulFired = true;
    });

    // Still playing until current sentence finishes
    expect(playing).toBe(true);
    expect(gracefulFired).toBe(false);

    FakeAudio.latest?.onended?.();
    expect(playing).toBe(false);
    expect(gracefulFired).toBe(true);

    queue.dispose();
  });
});
