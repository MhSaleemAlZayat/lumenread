import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioQueueController } from './audioQueue';
import type { PageSentence } from '../types/reader';

function makeSentence(index: number, text: string, pageNumber = 1): PageSentence {
  return {
    id: `p${pageNumber}-s${index}`,
    pageNumber,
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

  it('buffers the active sentence first, then sequentially prefetches the next 2 sentences', async () => {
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
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(activeIds).toEqual(['p1-s0']);
    // Active (0) synthesized first, then sequential lookahead (1, 2); sentence 3 not yet requested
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

  it('applies setRestoredPosition even when called before setSentences includes the target page', async () => {
    const synthesize = vi.fn(async () => new Blob(['wav'], { type: 'audio/wav' }));
    const activeIds: string[] = [];

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: (s) => activeIds.push(s.id),
        onPlaybackStateChange: () => {},
        onError: () => {},
      },
      synthesize,
      { contextRewindEnabled: false },
    );

    // Initially only Page 1 is extracted; restore targets Page 26 sentence 1
    queue.setSentences([makeSentence(0, 'Page 1 intro.', 1)]);
    queue.setVoice('ar_JO-clartts-medium');
    queue.setRestoredPosition('p26-s1');

    // Page 26 arrives afterward via setSentences
    queue.setSentences([
      makeSentence(0, 'Page 1 intro.', 1),
      makeSentence(0, 'Page 26 zero.', 26),
      makeSentence(1, 'Page 26 one.', 26),
      makeSentence(2, 'Page 26 two.', 26),
    ]);

    // Pressing Play must start at p26-s1 (never jump back to p1-s0) and advance to p26-s2
    queue.togglePlayPause();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(activeIds).toEqual(['p26-s1']);

    FakeAudio.latest?.onended?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(activeIds).toEqual(['p26-s1', 'p26-s2']);

    queue.dispose();
  });

  it('does not rewind across unextracted page gaps on resume', async () => {
    const synthesize = vi.fn(async () => new Blob(['wav'], { type: 'audio/wav' }));
    const activeIds: string[] = [];

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: (s) => activeIds.push(s.id),
        onPlaybackStateChange: () => {},
        onError: () => {},
      },
      synthesize,
      { contextRewindEnabled: true, rewindSentences: 1, rewindThresholdMs: 300_000 },
    );

    // Pages 1-2 and Page 26 are extracted, but Page 25 is NOT extracted yet
    queue.setSentences([
      makeSentence(0, 'Page 2 tail.', 2),
      makeSentence(0, 'Page 26 first.', 26),
      makeSentence(1, 'Page 26 second.', 26),
    ]);
    queue.setVoice('ar_JO-clartts-medium');
    queue.setRestoredPosition('p26-s0');

    // Context rewind must stay on p26-s0 instead of jumping 24 pages back to p2-s0
    queue.togglePlayPause();
    await Promise.resolve();
    await Promise.resolve();
    expect(activeIds).toEqual(['p26-s0']);

    queue.dispose();
  });

  it('keeps advancing to the next sentence on the same page if setSentences filters out the active sentence mid-playback', async () => {
    const synthesize = vi.fn(async () => new Blob(['wav'], { type: 'audio/wav' }));
    const activeIds: string[] = [];

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: (s) => activeIds.push(s.id),
        onPlaybackStateChange: () => {},
        onError: () => {},
      },
      synthesize,
    );

    const p1 = makeSentence(0, 'Page 1.', 1);
    const p26s0 = makeSentence(0, 'Skipped header clicked.', 26);
    const p26s1 = makeSentence(1, 'Next paragraph.', 26);

    queue.setSentences([p1, p26s0, p26s1]);
    queue.setVoice('ar_JO-clartts-medium');

    await queue.playFromSentence('p26-s0');
    expect(activeIds).toEqual(['p26-s0']);

    // Neighboring page finishes extracting and skipHeaders removes p26-s0 from orderedSentences
    queue.setSentences([p1, p26s1]);

    // Ending p26-s0 must advance to p26-s1, NOT restart at p1-s0
    FakeAudio.latest?.onended?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(activeIds).toEqual(['p26-s0', 'p26-s1']);

    queue.dispose();
  });

  it('requests active sentence before lookahead and does not block playback on slow lookahead', async () => {
    const resolvers = new Map<string, (blob: Blob) => void>();
    const requestedOrder: string[] = [];
    const playbackStates: Array<{ playing: boolean; buffering: boolean }> = [];

    const synthesize = vi.fn((text: string) => {
      requestedOrder.push(text);
      return new Promise<Blob>((resolve) => {
        resolvers.set(text, resolve);
      });
    });

    const queue = new AudioQueueController(
      {
        onActiveSentenceChange: () => {},
        onPlaybackStateChange: (playing, buffering) => playbackStates.push({ playing, buffering }),
        onError: () => {},
      },
      synthesize,
    );

    queue.setSentences([
      makeSentence(0, 'Active zero.'),
      makeSentence(1, 'Lookahead one.'),
      makeSentence(2, 'Lookahead two.'),
    ]);
    queue.setVoice('kokoro_af_bella');

    const playPromise = queue.playFromIndex(0);
    // While active sentence is pending, NO lookahead request may start yet
    expect(requestedOrder).toEqual(['Active zero.']);
    expect(playbackStates[playbackStates.length - 1]).toEqual({ playing: true, buffering: true });

    // Resolve active sentence -> playback starts immediately, and ONLY N+1 lookahead starts next
    resolvers.get('Active zero.')!(new Blob(['wav0'], { type: 'audio/wav' }));
    await playPromise;

    expect(playbackStates[playbackStates.length - 1]).toEqual({ playing: true, buffering: false });
    expect(requestedOrder).toEqual(['Active zero.', 'Lookahead one.']);
    // Lookahead two must wait until Lookahead one finishes (sequential prefetch)
    expect(requestedOrder).not.toContain('Lookahead two.');

    // Finish Lookahead one -> now Lookahead two starts
    resolvers.get('Lookahead one.')!(new Blob(['wav1'], { type: 'audio/wav' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(requestedOrder).toEqual(['Active zero.', 'Lookahead one.', 'Lookahead two.']);

    // Advancing to buffered Lookahead one reports buffering=false immediately
    playbackStates.length = 0;
    FakeAudio.latest?.onended?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(playbackStates[0]).toEqual({ playing: true, buffering: false });

    // Advancing to unbuffered Lookahead two reports buffering=true until resolved
    playbackStates.length = 0;
    FakeAudio.latest?.onended?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(playbackStates[0]).toEqual({ playing: true, buffering: true });

    resolvers.get('Lookahead two.')!(new Blob(['wav2'], { type: 'audio/wav' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(playbackStates[playbackStates.length - 1]).toEqual({ playing: true, buffering: false });

    queue.dispose();
  });

  it('aborts stale voice requests on voice switch and discards late old-voice responses', async () => {
    const calls: Array<{
      text: string;
      voiceId: string;
      signal: AbortSignal;
      resolve: (blob: Blob) => void;
    }> = [];

    const synthesize = vi.fn(
      (text: string, voiceId: string, _speed: number, signal: AbortSignal) =>
        new Promise<Blob>((resolve) => {
          calls.push({ text, voiceId, signal, resolve });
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

    queue.setSentences([makeSentence(0, 'Sentence zero.'), makeSentence(1, 'Sentence one.')]);
    queue.setVoice('en_US-amy-medium');

    void queue.playFromIndex(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].voiceId).toBe('en_US-amy-medium');

    // Switch from Piper to Kokoro while Piper request is still in-flight
    queue.setVoice('kokoro_af_bella');
    expect(calls[0].signal.aborted).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1].voiceId).toBe('kokoro_af_bella');
    expect(calls[1].text).toBe('Sentence zero.');

    // Even if the stale Piper promise resolves anyway, it must NOT start playback or enter buffer
    FakeAudio.latest = null;
    calls[0].resolve(new Blob(['stale-piper'], { type: 'audio/wav' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(FakeAudio.latest).toBeNull();

    // Resolving the Kokoro request starts playback cleanly
    calls[1].resolve(new Blob(['fresh-kokoro'], { type: 'audio/wav' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(FakeAudio.latest).not.toBeNull();

    queue.dispose();
  });
});
