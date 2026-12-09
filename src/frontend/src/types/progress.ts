import type { SupportedLanguage } from './library';

export type ThemeMode = 0 | 1 | 2; // 0 = Original, 1 = Sepia, 2 = Dark

export interface ReadingProgressDto {
  bookId: string;
  pageNumber: number;
  sentenceIndex: number;
  percentComplete: number;
  preferredVoiceId: string | null;
  preferredSpeed: number | null;
  updatedAtUtc: string;
}

export interface SaveReadingProgressPayload {
  pageNumber: number;
  sentenceIndex: number;
  percentComplete: number;
  preferredVoiceId: string | null;
  preferredSpeed: number | null;
}

export interface UserPreferenceDto {
  uiLanguage: SupportedLanguage;
  defaultEnglishVoiceId: string | null;
  defaultArabicVoiceId: string | null;
  defaultSpeed: number;
  themeMode: ThemeMode;
  updatedAtUtc: string;
}

export interface SaveUserPreferencePayload {
  uiLanguage: SupportedLanguage;
  defaultEnglishVoiceId: string | null;
  defaultArabicVoiceId: string | null;
  defaultSpeed: number;
  themeMode: ThemeMode;
}
