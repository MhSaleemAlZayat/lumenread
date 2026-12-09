import type { BoundingBox, PageSentence, RawPdfTextItem } from '../types/reader';

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\uFEFF]/g;
const ABBREVIATIONS = new Set([
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'sr.',
  'jr.',
  'st.',
  'vs.',
  'etc.',
  'e.g.',
  'i.e.',
  'fig.',
  'no.',
  'vol.',
]);

const MAX_SENTENCE_CHARS = 250;

interface PositionedFragment {
  text: string;
  box: BoundingBox;
  lineIndex: number;
}

interface IndexedChar {
  box: BoundingBox;
  lineIndex: number;
}

export function detectTextLanguage(text: string, fallback: 'en' | 'ar' = 'en'): 'en' | 'ar' {
  let arabicCount = 0;
  let latinCount = 0;

  for (const ch of text) {
    if (ARABIC_CHAR_REGEX.test(ch)) {
      arabicCount++;
    } else if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) {
      latinCount++;
    }
  }

  if (arabicCount === 0 && latinCount === 0) {
    return fallback;
  }

  return arabicCount >= latinCount ? 'ar' : 'en';
}

export function normalizeTextFragment(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(ZERO_WIDTH_REGEX, '')
    .replace(/\s+/g, ' ');
}

/**
 * Converts PDF.js TextContent items (in bottom-left PDF coordinates) into ordered,
 * cleaned sentences with normalized (0..1) top-left bounding boxes.
 */
export function extractPageSentences(
  rawItems: RawPdfTextItem[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
  defaultLanguage: 'en' | 'ar',
): PageSentence[] {
  if (pageWidth <= 0 || pageHeight <= 0 || rawItems.length === 0) {
    return [];
  }

  const normalizedItems = rawItems
    .map((item) => {
      const text = normalizeTextFragment(item.str);
      if (!text.trim()) return null;

      const tx = item.transform[4] ?? 0;
      const ty = item.transform[5] ?? 0;
      const fontHeight =
        item.height > 0
          ? item.height
          : Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0) || 12;

      const x = clamp01(tx / pageWidth);
      const height = clamp01(fontHeight / pageHeight);
      const y = clamp01(1 - (ty + fontHeight) / pageHeight);
      const width = clamp01(Math.max(item.width, fontHeight * 0.4) / pageWidth);

      return { text, box: { x, y, width, height } };
    })
    .filter((x): x is { text: string; box: BoundingBox } => x !== null);

  if (normalizedItems.length === 0) {
    return [];
  }

  // Group items into visual lines by vertical center
  const sortedByY = [...normalizedItems].sort((a, b) => a.box.y - b.box.y);
  const lines: Array<{ yCenter: number; height: number; items: Array<{ text: string; box: BoundingBox }> }> = [];

  for (const item of sortedByY) {
    const center = item.box.y + item.box.height / 2;
    const match = lines.find(
      (line) => Math.abs(line.yCenter - center) <= Math.max(line.height, item.box.height) * 0.55,
    );

    if (match) {
      match.items.push(item);
      match.yCenter = (match.yCenter + center) / 2;
      match.height = Math.max(match.height, item.box.height);
    } else {
      lines.push({ yCenter: center, height: item.box.height, items: [item] });
    }
  }

  // Order items within each line according to LTR or Arabic RTL
  const orderedFragments: PositionedFragment[] = [];
  lines.forEach((line, lineIndex) => {
    const lineText = line.items.map((i) => i.text).join(' ');
    const lineLang = detectTextLanguage(lineText, defaultLanguage);
    const ordered = [...line.items].sort((a, b) =>
      lineLang === 'ar' ? b.box.x - a.box.x : a.box.x - b.box.x,
    );

    for (const item of ordered) {
      orderedFragments.push({ text: item.text, box: item.box, lineIndex });
    }
  });

  // Build unified text + per-character box map while fixing English hyphenated line breaks
  let fullText = '';
  const charMap: IndexedChar[] = [];

  for (let i = 0; i < orderedFragments.length; i++) {
    const frag = orderedFragments[i];
    const trimmed = frag.text.trim();
    if (!trimmed) continue;

    const prevLine = charMap.length > 0 ? charMap[charMap.length - 1].lineIndex : frag.lineIndex;
    const isLineBreak = frag.lineIndex !== prevLine;

    if (fullText.length > 0) {
      if (isLineBreak && isEnglishHyphenBreak(fullText, trimmed)) {
        // Remove trailing hyphen and join directly
        fullText = fullText.slice(0, -1);
        charMap.pop();
      } else if (!fullText.endsWith(' ')) {
        fullText += ' ';
        charMap.push({ box: frag.box, lineIndex: frag.lineIndex });
      }
    }

    for (let c = 0; c < trimmed.length; c++) {
      fullText += trimmed[c];
      charMap.push({ box: frag.box, lineIndex: frag.lineIndex });
    }
  }

  const spans = splitIntoSentenceSpans(fullText);
  const sentences: PageSentence[] = [];

  spans.forEach((span, idx) => {
    const text = fullText.slice(span.start, span.end).trim();
    if (!text) return;

    const sliceChars = charMap.slice(span.start, span.end);
    const boxes = mergeBoxesByLine(sliceChars);
    const language = detectTextLanguage(text, defaultLanguage);

    sentences.push({
      id: `p${pageNumber}-s${idx}`,
      pageNumber,
      sentenceIndex: idx,
      text,
      language,
      boxes,
    });
  });

  return sentences;
}

function isEnglishHyphenBreak(previousText: string, nextFragment: string): boolean {
  if (!previousText.endsWith('-')) return false;
  if (previousText.length < 2) return false;
  const charBeforeHyphen = previousText[previousText.length - 2];
  const firstNextChar = nextFragment[0];
  return /[A-Za-z]/.test(charBeforeHyphen) && /[a-z]/.test(firstNextChar);
}

function splitIntoSentenceSpans(text: string): Array<{ start: number; end: number }> {
  const rawSpans: Array<{ start: number; end: number }> = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isTerminal = ch === '.' || ch === '!' || ch === '?' || ch === '؟' || ch === '؛';
    if (!isTerminal) continue;

    if (ch === '.' && shouldIgnorePeriod(text, i)) {
      continue;
    }

    const nextChar = text[i + 1];
    if (nextChar !== undefined && !/\s|["'»”)\]]/.test(nextChar)) {
      continue;
    }

    let end = i + 1;
    while (end < text.length && /["'»”)\]]/.test(text[end])) {
      end++;
    }

    pushSubSpans(text, start, end, rawSpans);

    while (end < text.length && /\s/.test(text[end])) {
      end++;
    }
    start = end;
    i = end - 1;
  }

  if (start < text.length) {
    pushSubSpans(text, start, text.length, rawSpans);
  }

  return rawSpans;
}

function shouldIgnorePeriod(text: string, periodIndex: number): boolean {
  // Ignore decimal numbers like 3.14
  const prev = text[periodIndex - 1];
  const next = text[periodIndex + 1];
  if (prev && next && /\d/.test(prev) && /\d/.test(next)) {
    return true;
  }

  // Extract token ending at periodIndex to check abbreviations (Dr., e.g., etc.)
  let tokenStart = periodIndex;
  while (tokenStart > 0 && !/\s/.test(text[tokenStart - 1])) {
    tokenStart--;
  }
  const token = text.slice(tokenStart, periodIndex + 1).toLowerCase();
  return ABBREVIATIONS.has(token);
}

function pushSubSpans(
  text: string,
  start: number,
  end: number,
  output: Array<{ start: number; end: number }>,
): void {
  let cursor = start;
  while (cursor < end && /\s/.test(text[cursor])) cursor++;

  while (end - cursor > MAX_SENTENCE_CHARS) {
    const windowEnd = cursor + MAX_SENTENCE_CHARS;
    let splitAt = -1;

    // Prefer splitting at Arabic/English comma or semicolon
    for (let i = windowEnd; i > cursor + 40; i--) {
      if (text[i] === '،' || text[i] === ',' || text[i] === ';') {
        splitAt = i + 1;
        break;
      }
    }

    // Fallback to nearest whitespace
    if (splitAt === -1) {
      for (let i = windowEnd; i > cursor + 20; i--) {
        if (/\s/.test(text[i])) {
          splitAt = i;
          break;
        }
      }
    }

    if (splitAt === -1) {
      splitAt = windowEnd;
    }

    output.push({ start: cursor, end: splitAt });
    cursor = splitAt;
    while (cursor < end && /\s/.test(text[cursor])) cursor++;
  }

  if (cursor < end) {
    output.push({ start: cursor, end });
  }
}

function mergeBoxesByLine(chars: IndexedChar[]): BoundingBox[] {
  const byLine = new Map<number, BoundingBox>();

  for (const item of chars) {
    const existing = byLine.get(item.lineIndex);
    if (!existing) {
      byLine.set(item.lineIndex, { ...item.box });
      continue;
    }

    const minX = Math.min(existing.x, item.box.x);
    const minY = Math.min(existing.y, item.box.y);
    const maxX = Math.max(existing.x + existing.width, item.box.x + item.box.width);
    const maxY = Math.max(existing.y + existing.height, item.box.y + item.box.height);

    byLine.set(item.lineIndex, {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    });
  }

  return Array.from(byLine.values());
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
