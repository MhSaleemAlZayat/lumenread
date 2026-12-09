import type {
  ReadingProgressDto,
  SaveReadingProgressPayload,
  SaveUserPreferencePayload,
  UserPreferenceDto,
} from '../types/progress';

export async function getReadingProgress(
  bookId: string,
  signal?: AbortSignal,
): Promise<ReadingProgressDto> {
  const response = await fetch(`/api/books/${bookId}/progress`, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load reading progress (${response.status})`);
  }
  return (await response.json()) as ReadingProgressDto;
}

export async function saveReadingProgress(
  bookId: string,
  payload: SaveReadingProgressPayload,
  keepalive = false,
): Promise<void> {
  await fetch(`/api/books/${bookId}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive,
  });
}

export async function getUserPreferences(signal?: AbortSignal): Promise<UserPreferenceDto> {
  const response = await fetch('/api/preferences', { signal });
  if (!response.ok) {
    throw new Error(`Failed to load preferences (${response.status})`);
  }
  return (await response.json()) as UserPreferenceDto;
}

export async function saveUserPreferences(payload: SaveUserPreferencePayload): Promise<void> {
  await fetch('/api/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
