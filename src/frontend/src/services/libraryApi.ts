import type {
  BookDto,
  BookLanguageCode,
  BookMetadataInput,
  ProblemDetails,
  UpdateBookMetadataPayload,
} from '../types/library';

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
  language: BookLanguageCode,
  metadata?: BookMetadataInput,
  signal?: AbortSignal,
): Promise<BookDto> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('language', language);

  if (metadata?.title?.trim()) formData.append('title', metadata.title.trim());
  if (typeof metadata?.pageCount === 'number' && metadata.pageCount >= 0) {
    formData.append('pageCount', String(metadata.pageCount));
  }
  if (metadata?.category?.trim()) formData.append('category', metadata.category.trim());
  if (metadata?.author?.trim()) formData.append('author', metadata.author.trim());
  if (metadata?.publisher?.trim()) formData.append('publisher', metadata.publisher.trim());
  if (metadata?.publishedDate?.trim()) formData.append('publishedDate', metadata.publishedDate.trim());
  if (metadata?.edition?.trim()) formData.append('edition', metadata.edition.trim());
  if (metadata?.isbn?.trim()) formData.append('isbn', metadata.isbn.trim());
  if (metadata?.description?.trim()) formData.append('description', metadata.description.trim());
  if (metadata?.tags?.trim()) formData.append('tags', metadata.tags.trim());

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

export async function updateBookMetadata(
  id: string,
  payload: UpdateBookMetadataPayload,
  signal?: AbortSignal,
): Promise<BookDto> {
  const response = await fetch(`/api/books/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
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
