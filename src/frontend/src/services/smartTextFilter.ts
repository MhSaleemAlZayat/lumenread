import type { PageSentence } from '../types/reader';

const TOP_MARGIN_THRESHOLD = 0.09;
const BOTTOM_MARGIN_THRESHOLD = 0.91;

// Matches Western (0-9) and Eastern Arabic-Indic (٠-٩) standalone page numbers & Roman numerals
const PAGE_NUMBER_PATTERNS: RegExp[] = [
  /^[-–—•|[\]()\s]*[0-9٠-٩]+(?:\s*[/|]\s*[0-9٠-٩]+)?[-–—•|[\]()\s]*$/,
  /^(?:page|p\.?|pg\.?)\s*[0-9]+(?:\s*(?:of|\/)\s*[0-9]+)?$/i,
  /^(?:ص|صفحة)\s*[0-9٠-٩]+(?:\s*(?:من|\/)\s*[0-9٠-٩]+)?$/,
  /^[-–—\s]*[ivxlcdm]{1,7}[-–—\s]*$/i,
];

function isInMarginBand(sentence: PageSentence): 'top' | 'bottom' | null {
  if (sentence.boxes.length === 0) return null;

  const minY = Math.min(...sentence.boxes.map((b) => b.y));
  const maxY = Math.max(...sentence.boxes.map((b) => b.y + b.height));

  if (maxY <= TOP_MARGIN_THRESHOLD + 0.03 && minY < TOP_MARGIN_THRESHOLD) {
    return 'top';
  }
  if (minY >= BOTTOM_MARGIN_THRESHOLD - 0.03 && maxY > BOTTOM_MARGIN_THRESHOLD) {
    return 'bottom';
  }
  return null;
}

export function isStandalonePageNumber(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 24) return false;
  return PAGE_NUMBER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function normalizeHeaderKey(text: string, band: 'top' | 'bottom'): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[0-9٠-٩]+/g, '#')
    .replace(/\b[ivxlcdm]{1,7}\b/gi, '#')
    .replace(/\s+/g, ' ');
  return `${band}:${normalized}`;
}

/**
 * Identifies sentence IDs that represent standalone page numbers or repeating
 * running headers/footers in the top/bottom page margins.
 */
export function computeSkippedSentenceIds(
  sentencesByPage: Record<number, PageSentence[]>,
): Set<string> {
  const skipped = new Set<string>();
  const marginCandidates = new Map<string, { pages: Set<number>; sentenceIds: string[] }>();

  for (const [pageKey, sentences] of Object.entries(sentencesByPage)) {
    const pageNum = Number(pageKey);
    for (const sentence of sentences) {
      const band = isInMarginBand(sentence);
      if (!band) continue;

      if (isStandalonePageNumber(sentence.text)) {
        skipped.add(sentence.id);
        continue;
      }

      // Running headers/footers are short margin lines repeated across multiple pages
      if (sentence.text.trim().length <= 100) {
        const key = normalizeHeaderKey(sentence.text, band);
        let entry = marginCandidates.get(key);
        if (!entry) {
          entry = { pages: new Set<number>(), sentenceIds: [] };
          marginCandidates.set(key, entry);
        }
        entry.pages.add(pageNum);
        entry.sentenceIds.push(sentence.id);
      }
    }
  }

  for (const entry of marginCandidates.values()) {
    if (entry.pages.size >= 2) {
      for (const id of entry.sentenceIds) {
        skipped.add(id);
      }
    }
  }

  return skipped;
}
