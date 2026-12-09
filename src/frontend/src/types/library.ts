export type SupportedLanguage = 0 | 1; // 0 = En, 1 = Ar

export interface BookDto {
  id: string;
  title: string;
  originalFileName: string;
  fileSizeBytes: number;
  pageCount: number;
  detectedLanguage: SupportedLanguage;
  createdAtUtc: string;
  lastOpenedAtUtc: string;
}

export interface ProblemDetails {
  title?: string;
  detail?: string;
  status?: number;
  traceId?: string;
}
