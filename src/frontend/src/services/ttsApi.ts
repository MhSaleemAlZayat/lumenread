import type { ProblemDetails } from '../types/library';
import type { VoiceDto } from '../types/tts';
import { ApiError } from './libraryApi';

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
