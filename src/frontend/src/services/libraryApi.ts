import type { BookDto, ProblemDetails } from '../types/library';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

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

export async function listBooks(signal?: AbortSignal): Promise<BookDto[]> {
  const response = await fetch('/api/books', { signal });
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as BookDto[];
}

export async function uploadBook(
  file: File,
  language: 'en' | 'ar',
  signal?: AbortSignal,
): Promise<BookDto> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('language', language);

  const response = await fetch('/api/books', {
    method: 'POST',
    body: formData,
    signal,
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  return (await response.json()) as BookDto;
}

export async function deleteBook(id: string): Promise<void> {
  const response = await fetch(`/api/books/${id}`, { method: 'DELETE' });
  if (!response.ok) {
    throw await parseError(response);
  }
}
