export type BookmarkKind = 0 | 1; // 0 = Bookmark, 1 = Highlight

export interface BookmarkDto {
  id: string;
  bookId: string;
  pageNumber: number;
  sentenceIndex: number;
  textSnippet: string;
  kind: BookmarkKind;
  color: string;
  note: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CreateBookmarkPayload {
  pageNumber: number;
  sentenceIndex: number;
  textSnippet: string;
  kind: BookmarkKind;
  color?: string;
  note?: string;
}

export interface UpdateBookmarkPayload {
  note?: string | null;
  color?: string;
}
