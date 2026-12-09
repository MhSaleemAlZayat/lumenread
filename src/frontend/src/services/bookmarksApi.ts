import type {
  BookmarkDto,
  CreateBookmarkPayload,
  UpdateBookmarkPayload,
} from '../types/bookmark';

export async function listBookmarks(
  bookId: string,
  signal?: AbortSignal,
): Promise<BookmarkDto[]> {
  const response = await fetch(`/api/books/${bookId}/bookmarks`, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load bookmarks (${response.status})`);
  }
  return (await response.json()) as BookmarkDto[];
}

export async function createBookmark(
  bookId: string,
  payload: CreateBookmarkPayload,
): Promise<BookmarkDto> {
  const response = await fetch(`/api/books/${bookId}/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Failed to save bookmark (${response.status})`);
  }
  return (await response.json()) as BookmarkDto;
}

export async function updateBookmark(
  bookId: string,
  bookmarkId: string,
  payload: UpdateBookmarkPayload,
): Promise<BookmarkDto> {
  const response = await fetch(`/api/books/${bookId}/bookmarks/${bookmarkId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Failed to update bookmark (${response.status})`);
  }
  return (await response.json()) as BookmarkDto;
}

export async function deleteBookmark(bookId: string, bookmarkId: string): Promise<void> {
  const response = await fetch(`/api/books/${bookId}/bookmarks/${bookmarkId}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(`Failed to delete bookmark (${response.status})`);
  }
}
