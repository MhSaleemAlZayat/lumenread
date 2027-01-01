export type SupportedLanguage = 0 | 1; // 0 = En, 1 = Ar

export type BookLanguageCode = 'en' | 'ar';

export const BOOK_CATEGORIES = [
  'Philosophy',
  'Medical',
  'Science',
  'Algorithms',
  'Computer Science',
  'Mathematics',
  'Engineering',
  'History',
  'Literature',
  'Psychology',
  'Business',
  'Law',
  'Religion',
  'Art',
  'Self-Help',
  'General',
] as const;

export type BookCategoryPreset = (typeof BOOK_CATEGORIES)[number];

export interface BookMetadataInput {
  title?: string;
  pageCount?: number;
  category?: string;
  author?: string;
  publisher?: string;
  publishedDate?: string;
  edition?: string;
  isbn?: string;
  description?: string;
  tags?: string;
}

export interface BookDto {
  id: string;
  title: string;
  originalFileName: string;
  fileSizeBytes: number;
  pageCount: number;
  detectedLanguage: SupportedLanguage;
  createdAtUtc: string;
  lastOpenedAtUtc: string;
  category?: string | null;
  author?: string | null;
  publisher?: string | null;
  publishedDate?: string | null;
  edition?: string | null;
  isbn?: string | null;
  description?: string | null;
  tags?: string | null;
}

export interface UpdateBookMetadataPayload {
  title: string;
  language: BookLanguageCode;
  pageCount: number;
  category?: string | null;
  author?: string | null;
  publisher?: string | null;
  publishedDate?: string | null;
  edition?: string | null;
  isbn?: string | null;
  description?: string | null;
  tags?: string | null;
}

export interface ProblemDetails {
  title?: string;
  detail?: string;
  status?: number;
  traceId?: string;
}
