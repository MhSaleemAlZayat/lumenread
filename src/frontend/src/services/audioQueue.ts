import type { PageSentence } from '../types/reader';
import { synthesizeSentence } from './ttsApi';

export type SynthesizeFn = (
  text: string,
  voiceId: string,
  speed: number,
  signal: AbortSignal,
) => Promise<Blob>;

export interface AudioQueueCallbacks {
  onActiveSentenceChange: (sentence: PageSentence) => void;
  onPlaybackStateChange: (isPlaying: boolean, isBuffering: boolean) => void;
  onError: (message: string | null) => void;
}

interface BufferedEntry {
  url: string;
  synthesizedSpeed: number;
}

const LOOKAHEAD_COUNT = 2;
const DEFAULT_REWIND_PAUSE_MS = 5 * 60 * 1000; // 5 minutes

export interface AudioQueueOptions {
  contextRewindEnabled?: boolean;
  rewindSentences?: number;
  rewindThresholdMs?: number;
  now?: () => number;
}

export class AudioQueueController {
  private sentences: PageSentence[] = [];
  private currentIndex = -1;
  private activeSentenceId: string | null = null;
  private pendingRestoredId: string | null = null;
  private voiceId: string | null = null;
  private speed = 1.0;
  private isPlaying = false;
  private contextRewindEnabled: boolean;
  private rewindSentences: number;
  private readonly rewindThresholdMs: number;
  private readonly now: () => number;
  private lastPausedAtMs: number | null = null;
  private pendingPauseAfterSentence = false;
  private onGracefulPause: (() => void) | null = null;

  private readonly buffer = new Map<string, BufferedEntry>();
  private readonly pendingControllers = new Map<string, AbortController>();
  private readonly pendingPromises = new Map<string, Promise<BufferedEntry | null>>();
  private activeAudio: HTMLAudioElement | null = null;
  private playGeneration = 0;
  private prefetchGeneration = 0;

  private readonly callbacks: AudioQueueCallbacks;
  private readonly synthesize: SynthesizeFn;

  constructor(
    callbacks: AudioQueueCallbacks,
    synthesize: SynthesizeFn = synthesizeSentence,
    options: AudioQueueOptions = {},
  ) {
    this.callbacks = callbacks;
    this.synthesize = synthesize;
    this.contextRewindEnabled = options.contextRewindEnabled ?? true;
    this.rewindSentences = Math.max(1, Math.min(2, options.rewindSentences ?? 1));
    this.rewindThresholdMs = options.rewindThresholdMs ?? DEFAULT_REWIND_PAUSE_MS;
    this.now = options.now ?? (() => Date.now());
  }

  setContextRewind(enabled: boolean, sentences = 1): void {
    this.contextRewindEnabled = enabled;
    this.rewindSentences = Math.max(1, Math.min(2, sentences));
  }

  /**
   * Marks the restored sentence position as paused long enough to trigger context rewind
   * when the user first presses Play after reopening a book. If the sentence hasn't arrived
   * via setSentences() yet, remembers its ID and applies it as soon as it appears.
   */
  setRestoredPosition(sentenceId: string): void {
    const idx = this.sentences.findIndex((s) => s.id === sentenceId);
    if (idx >= 0) {
      this.currentIndex = idx;
      this.activeSentenceId = sentenceId;
      this.pendingRestoredId = null;
      this.lastPausedAtMs = this.now() - this.rewindThresholdMs - 1;
    } else {
      this.pendingRestoredId = sentenceId;
    }
  }

  /**
   * Keeps idle queue cursor aligned with the visually highlighted sentence so pressing Play
   * starts from the visible sentence instead of falling back to index 0 (Page 1).
   */
  syncIdlePosition(sentenceId: string): void {
    if (this.isPlaying || this.currentIndex >= 0) return;
    const idx = this.sentences.findIndex((s) => s.id === sentenceId);
    if (idx >= 0) {
      this.currentIndex = idx;
      this.activeSentenceId = sentenceId;
    }
  }

  /**
   * Requests a gentle pause after the currently playing sentence finishes naturally.
   */
  requestPauseAfterCurrentSentence(onPaused?: () => void): void {
    if (!this.isPlaying) {
      onPaused?.();
      return;
    }
    this.pendingPauseAfterSentence = true;
    this.onGracefulPause = onPaused ?? null;
  }

  cancelPendingGracefulPause(): void {
    this.pendingPauseAfterSentence = false;
    this.onGracefulPause = null;
  }

  setSentences(sentences: PageSentence[]): void {
    const currentSentence =
      this.currentIndex >= 0 ? this.sentences[this.currentIndex] ?? null : null;
    const currentId = currentSentence?.id ?? this.activeSentenceId;
    this.sentences = sentences;

    if (this.pendingRestoredId) {
      const restoredIdx = sentences.findIndex((s) => s.id === this.pendingRestoredId);
      if (restoredIdx >= 0) {
        this.currentIndex = restoredIdx;
        this.activeSentenceId = this.pendingRestoredId;
        this.pendingRestoredId = null;
        this.lastPausedAtMs = this.now() - this.rewindThresholdMs - 1;
        return;
      }
    }

    if (currentId) {
      const updatedIndex = sentences.findIndex((s) => s.id === currentId);
      if (updatedIndex >= 0) {
        this.currentIndex = updatedIndex;
        return;
      }

      // Preserve the active sentence if it was filtered out (e.g. skipHeaders) mid-playback
      // so audio.onended advances to the next sentence on that page instead of jumping to index 0.
      if (currentSentence && this.isPlaying) {
        const insertAt = sentences.findIndex(
          (s) =>
            s.pageNumber > currentSentence.pageNumber ||
            (s.pageNumber === currentSentence.pageNumber &&
              s.sentenceIndex > currentSentence.sentenceIndex),
        );
        const withActive = [...sentences];
        const idx = insertAt === -1 ? withActive.length : insertAt;
        withActive.splice(idx, 0, currentSentence);
        this.sentences = withActive;
        this.currentIndex = idx;
        return;
      }

      if (currentSentence) {
        const nextIdx = sentences.findIndex(
          (s) =>
            s.pageNumber > currentSentence.pageNumber ||
            (s.pageNumber === currentSentence.pageNumber &&
              s.sentenceIndex >= currentSentence.sentenceIndex),
        );
        this.currentIndex = nextIdx;
        this.activeSentenceId = nextIdx >= 0 ? sentences[nextIdx].id : null;
        return;
      }

      this.currentIndex = -1;
    }
  }

  setVoice(voiceId: string | null): void {
    if (this.voiceId === voiceId) return;
    this.voiceId = voiceId;
    const wasPlaying = this.isPlaying;
    const idx = this.currentIndex;

    this.playGeneration++;
    this.stopCurrentAudioElement();
    this.clearPrefetchAndAbort();
    if (wasPlaying && idx >= 0 && voiceId) {
      void this.playFromIndex(idx);
    }
  }

  setSpeed(speed: number): void {
    const clamped = Math.max(0.5, Math.min(2.5, Math.round(speed * 100) / 100));
    this.speed = clamped;

    if (this.activeAudio) {
      const currentSentence = this.sentences[this.currentIndex];
      const entry = currentSentence ? this.buffer.get(currentSentence.id) : undefined;
      const baseSpeed = entry?.synthesizedSpeed ?? 1.0;
      // Adjust playbackRate relative to the speed used during synthesis for instant feedback
      this.activeAudio.playbackRate = Math.max(0.5, Math.min(2.5, clamped / baseSpeed));
    }

    // Re-prefetch upcoming sentences sequentially at the new speed for clean prosody
    this.clearUpcomingBufferOnly();
    if (this.isPlaying && this.currentIndex >= 0) {
      void this.prefetchLookaheadSequentially(this.currentIndex, this.playGeneration);
    }
  }

  async playFromSentence(sentenceId: string): Promise<void> {
    const index = this.sentences.findIndex((s) => s.id === sentenceId);
    if (index === -1) return;
    await this.playFromIndex(index);
  }

  async playFromIndex(index: number): Promise<void> {
    if (index < 0 || index >= this.sentences.length) {
      this.stop();
      return;
    }

    if (!this.voiceId) {
      this.callbacks.onError('No voice selected.');
      return;
    }

    this.stopCurrentAudioElement();
    this.abortNonRelevantRequests(index);

    const generation = ++this.playGeneration;
    this.prefetchGeneration++;
    this.currentIndex = index;
    this.pendingRestoredId = null;
    this.isPlaying = true;
    this.callbacks.onError(null);

    const sentence = this.sentences[index];
    this.activeSentenceId = sentence.id;
    this.callbacks.onActiveSentenceChange(sentence);
    this.callbacks.onPlaybackStateChange(true, !this.buffer.has(sentence.id));

    // Priority-first: buffer the active sentence alone before starting any speculative lookahead
    // so N+1 / N+2 never race ahead of N for single-slot engines (Kokoro) or CPU cores (Piper).
    const entry = await this.ensureBuffered(sentence);
    if (generation !== this.playGeneration || !this.isPlaying) {
      return;
    }

    if (!entry) {
      this.isPlaying = false;
      this.callbacks.onPlaybackStateChange(false, false);
      return;
    }

    this.callbacks.onPlaybackStateChange(true, false);
    const audio = new Audio(entry.url);
    audio.playbackRate = Math.max(0.5, Math.min(2.5, this.speed / entry.synthesizedSpeed));
    this.activeAudio = audio;

    // Now that the active sentence is ready, prefetch N+1 then N+2 sequentially in the background
    void this.prefetchLookaheadSequentially(index, generation);

    audio.onended = () => {
      if (generation !== this.playGeneration) return;
      this.evictSentence(sentence.id);

      if (this.pendingPauseAfterSentence) {
        this.pendingPauseAfterSentence = false;
        const cb = this.onGracefulPause;
        this.onGracefulPause = null;
        this.isPlaying = false;
        this.activeAudio = null;
        this.lastPausedAtMs = this.now();
        if (this.currentIndex + 1 < this.sentences.length) {
          this.currentIndex += 1;
          this.activeSentenceId = this.sentences[this.currentIndex].id;
          this.callbacks.onActiveSentenceChange(this.sentences[this.currentIndex]);
        }
        this.callbacks.onPlaybackStateChange(false, false);
        cb?.();
        return;
      }

      if (this.currentIndex + 1 < this.sentences.length) {
        void this.playFromIndex(this.currentIndex + 1);
      } else {
        this.isPlaying = false;
        this.activeAudio = null;
        this.callbacks.onPlaybackStateChange(false, false);
      }
    };

    audio.onerror = () => {
      if (generation !== this.playGeneration) return;
      this.isPlaying = false;
      this.activeAudio = null;
      this.callbacks.onPlaybackStateChange(false, false);
      this.callbacks.onError('Audio playback failed.');
    };

    try {
      await audio.play();
    } catch (err) {
      if (generation === this.playGeneration) {
        this.isPlaying = false;
        this.callbacks.onPlaybackStateChange(false, false);
        this.callbacks.onError(err instanceof Error ? err.message : 'Unable to start audio.');
      }
    }
  }

  togglePlayPause(): void {
    if (this.isPlaying) {
      this.pause();
      return;
    }

    const shouldRewind =
      this.contextRewindEnabled &&
      this.lastPausedAtMs !== null &&
      this.currentIndex > 0 &&
      this.now() - this.lastPausedAtMs >= this.rewindThresholdMs;

    this.lastPausedAtMs = null;

    if (shouldRewind) {
      const current = this.sentences[this.currentIndex];
      const candidateIndex = Math.max(0, this.currentIndex - this.rewindSentences);
      const candidate = this.sentences[candidateIndex];
      // Only rewind within the same or immediately preceding page; never jump backward
      // across unextracted page gaps (e.g. from Page 26 sentence 0 back to Page 2).
      const targetIndex =
        current && candidate && current.pageNumber - candidate.pageNumber <= 1
          ? candidateIndex
          : this.currentIndex;
      void this.playFromIndex(targetIndex);
    } else if (this.activeAudio && this.currentIndex >= 0) {
      this.isPlaying = true;
      this.callbacks.onPlaybackStateChange(true, false);
      void this.activeAudio.play();
    } else if (this.sentences.length > 0) {
      const startIndex = this.currentIndex >= 0 ? this.currentIndex : 0;
      void this.playFromIndex(startIndex);
    }
  }

  pause(): void {
    this.isPlaying = false;
    this.lastPausedAtMs = this.now();
    this.activeAudio?.pause();
    this.callbacks.onPlaybackStateChange(false, false);
  }

  step(delta: number): void {
    if (this.sentences.length === 0) return;
    const base = this.currentIndex >= 0 ? this.currentIndex : 0;
    const next = Math.max(0, Math.min(this.sentences.length - 1, base + delta));

    if (this.isPlaying) {
      void this.playFromIndex(next);
    } else {
      this.currentIndex = next;
      this.activeSentenceId = this.sentences[next].id;
      this.callbacks.onActiveSentenceChange(this.sentences[next]);
    }
  }

  stop(): void {
    this.playGeneration++;
    this.isPlaying = false;
    this.stopCurrentAudioElement();
    this.clearPrefetchAndAbort();
    this.callbacks.onPlaybackStateChange(false, false);
  }

  dispose(): void {
    this.stop();
  }

  private async prefetchLookaheadSequentially(fromIndex: number, playGen: number): Promise<void> {
    const prefetchGen = ++this.prefetchGeneration;
    for (let offset = 1; offset <= LOOKAHEAD_COUNT; offset++) {
      if (
        prefetchGen !== this.prefetchGeneration ||
        playGen !== this.playGeneration ||
        !this.isPlaying
      ) {
        return;
      }
      const next = this.sentences[fromIndex + offset];
      if (!next) return;
      await this.ensureBuffered(next);
    }
  }

  private ensureBuffered(sentence: PageSentence): Promise<BufferedEntry | null> {
    const cached = this.buffer.get(sentence.id);
    if (cached) {
      return Promise.resolve(cached);
    }

    const inFlight = this.pendingPromises.get(sentence.id);
    if (inFlight) {
      return inFlight;
    }

    if (!this.voiceId) {
      return Promise.resolve(null);
    }

    const voiceId = this.voiceId;
    const speedAtRequest = this.speed;
    const controller = new AbortController();
    this.pendingControllers.set(sentence.id, controller);

    const promise = this.synthesize(sentence.text, voiceId, speedAtRequest, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted || this.voiceId !== voiceId) {
          return null;
        }
        const entry: BufferedEntry = {
          url: URL.createObjectURL(blob),
          synthesizedSpeed: speedAtRequest,
        };
        this.buffer.set(sentence.id, entry);
        return entry;
      })
      .catch((err: unknown) => {
        if ((err as Error).name !== 'AbortError') {
          this.callbacks.onError(err instanceof Error ? err.message : 'TTS synthesis failed.');
        }
        return null;
      })
      .finally(() => {
        this.pendingControllers.delete(sentence.id);
        this.pendingPromises.delete(sentence.id);
      });

    this.pendingPromises.set(sentence.id, promise);
    return promise;
  }

  private stopCurrentAudioElement(): void {
    if (this.activeAudio) {
      this.activeAudio.onended = null;
      this.activeAudio.onerror = null;
      this.activeAudio.pause();
      this.activeAudio = null;
    }
  }

  private abortNonRelevantRequests(targetIndex: number): void {
    const keepIds = new Set<string>();
    for (let offset = 0; offset <= LOOKAHEAD_COUNT; offset++) {
      const s = this.sentences[targetIndex + offset];
      if (s) keepIds.add(s.id);
    }

    for (const [id, controller] of this.pendingControllers) {
      if (!keepIds.has(id)) {
        controller.abort();
        this.pendingControllers.delete(id);
        this.pendingPromises.delete(id);
      }
    }

    for (const id of Array.from(this.buffer.keys())) {
      if (!keepIds.has(id)) {
        this.evictSentence(id);
      }
    }
  }

  private clearUpcomingBufferOnly(): void {
    this.prefetchGeneration++;
    const activeId = this.currentIndex >= 0 ? this.sentences[this.currentIndex]?.id : null;

    for (const [id, controller] of this.pendingControllers) {
      if (id !== activeId) {
        controller.abort();
        this.pendingControllers.delete(id);
        this.pendingPromises.delete(id);
      }
    }

    for (const id of Array.from(this.buffer.keys())) {
      if (id !== activeId) {
        this.evictSentence(id);
      }
    }
  }

  private clearPrefetchAndAbort(): void {
    this.prefetchGeneration++;
    for (const controller of this.pendingControllers.values()) {
      controller.abort();
    }
    this.pendingControllers.clear();
    this.pendingPromises.clear();

    for (const id of Array.from(this.buffer.keys())) {
      this.evictSentence(id);
    }
  }

  private evictSentence(id: string): void {
    const entry = this.buffer.get(id);
    if (entry) {
      URL.revokeObjectURL(entry.url);
      this.buffer.delete(id);
    }
  }
}
