import type { PageSentence } from '../types/reader';

const BASE_WPM_EN = 155;
const BASE_WPM_AR = 130;
const FALLBACK_WORDS_PER_PAGE = 260;

export interface ReadingEta {
  pageMinutes: number;
  bookMinutes: number;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateReadingEta(
  sentences: PageSentence[],
  activeSentenceId: string | null,
  currentPage: number,
  totalPages: number,
  speed: number,
  language: 'en' | 'ar',
): ReadingEta {
  const safeSpeed = Math.max(0.5, Math.min(2.5, speed));
  const effectiveWpm = (language === 'ar' ? BASE_WPM_AR : BASE_WPM_EN) * safeSpeed;

  // Average words per extracted page to extrapolate unread pages accurately
  const wordsByPage = new Map<number, number>();
  for (const s of sentences) {
    wordsByPage.set(s.pageNumber, (wordsByPage.get(s.pageNumber) ?? 0) + countWords(s.text));
  }

  let avgWordsPerPage = FALLBACK_WORDS_PER_PAGE;
  if (wordsByPage.size > 0) {
    let totalExtractedWords = 0;
    for (const w of wordsByPage.values()) {
      totalExtractedWords += w;
    }
    avgWordsPerPage = Math.max(40, totalExtractedWords / wordsByPage.size);
  }

  // Remaining words on the current page from the active sentence onward
  const hasCurrentPageSentences = wordsByPage.has(currentPage);
  const activeIdx = activeSentenceId
    ? Math.max(0, sentences.findIndex((s) => s.id === activeSentenceId))
    : 0;

  const remainingOnPageWords = hasCurrentPageSentences
    ? sentences
        .slice(activeIdx)
        .filter((s) => s.pageNumber === currentPage)
        .reduce((sum, s) => sum + countWords(s.text), 0)
    : avgWordsPerPage;

  const remainingPagesAfterCurrent = Math.max(0, totalPages - currentPage);
  const totalRemainingWords =
    remainingOnPageWords + remainingPagesAfterCurrent * avgWordsPerPage;

  return {
    pageMinutes: remainingOnPageWords / effectiveWpm,
    bookMinutes: totalRemainingWords / effectiveWpm,
  };
}

export function formatEtaDuration(minutes: number, locale: 'en' | 'ar'): string {
  const rounded = Math.ceil(minutes);
  if (rounded <= 0) {
    return locale === 'ar' ? '< 1 د' : '< 1m';
  }
  if (rounded < 60) {
    return locale === 'ar' ? `${rounded} د` : `${rounded}m`;
  }
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (locale === 'ar') {
    return mins > 0 ? `${hours} س ${mins} د` : `${hours} س`;
  }
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}
