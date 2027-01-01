import type { ProblemDetails } from '../types/library';
import type { VoiceDto } from '../types/tts';
import { ApiError } from './libraryApi';
import {
  getPreparedKokoroAudio,
  isPreparedKokoroCacheAvailable,
  storePreparedKokoroAudio,
} from './kokoroAudioCache';

async function parseError(response: Response): Promise<ApiError> {
  try {
    const problem = (await response.json()) as ProblemDetails;
    return new ApiError(
      problem.detail ?? problem.title ?? `Request failed (${response.status})`,
      response.status,
      problem.title,
    );
  } catch {
    return new ApiError(`Request failed (${response.status})`, response.status);
  }
}

export async function listVoices(
  language?: 'en' | 'ar',
  signal?: AbortSignal,
): Promise<VoiceDto[]> {
  const query = language ? `?language=${language}` : '';
  const response = await fetch(`/api/voices${query}`, { signal });
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as VoiceDto[];
}

export async function synthesizeSentence(
  text: string,
  voiceId: string,
  speed: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const isKokoro = voiceId.startsWith('kokoro_');
  if (isKokoro) {
    const cached = await getPreparedKokoroAudio(text, voiceId, speed);
    if (cached) return cached;
  }

  const audio = await fetchSentenceAudio(text, voiceId, speed, signal);
  if (isKokoro) {
    await storePreparedKokoroAudio(text, voiceId, speed, audio);
  }
  return audio;
}

async function fetchSentenceAudio(
  text: string,
  voiceId: string,
  speed: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await fetch('/api/tts/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voiceId, speed }),
    signal,
  });

  if (!response.ok) {
    throw await parseError(response);
  }
  return await response.blob();
}

export async function prepareKokoroAudio(
  texts: string[],
  voiceId: string,
  speed: number,
  signal: AbortSignal,
  onProgress: (completed: number, total: number) => void,
): Promise<void> {
  if (!(await isPreparedKokoroCacheAvailable())) {
    throw new Error('Local prepared audio storage is unavailable in this browser.');
  }
  for (let index = 0; index < texts.length; index++) {
    if (signal.aborted) throw new DOMException('Preparation cancelled.', 'AbortError');
    const cached = await getPreparedKokoroAudio(texts[index], voiceId, speed);
    if (!cached) {
      const audio = await fetchSentenceAudio(texts[index], voiceId, speed, signal);
      const stored = await storePreparedKokoroAudio(texts[index], voiceId, speed, audio);
      if (!stored) throw new Error('Prepared Kokoro audio could not be saved locally.');
    }
    onProgress(index + 1, texts.length);
  }
}

export async function previewVoice(voiceId: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch('/api/tts/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voiceId }),
    signal,
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  return await response.blob();
}
