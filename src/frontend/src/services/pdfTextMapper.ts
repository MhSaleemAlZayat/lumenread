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
  language: 'en' | 'ar';
  startsNewBlock: boolean;
}

interface IndexedChar {
  box: BoundingBox | null;
  lineIndex: number;
}

interface VisualLine {
  yCenter: number;
  yTop: number;
  yBottom: number;
  height: number;
  items: Array<{ text: string; box: BoundingBox }>;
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

function applyViewportTransform(
  vt: readonly number[],
  x: number,
  y: number,
): [number, number] {
  const vx = vt[0] * x + vt[2] * y + vt[4];
  const vy = vt[1] * x + vt[3] * y + vt[5];
  return [vx, vy];
}

/**
 * Converts PDF.js TextContent items into ordered, cleaned sentences with
 * pixel-accurate normalized (0..1) top-left bounding boxes using viewport.transform
 * (accounting for CropBox/MediaBox offsets and page rotation).
 */
export function extractPageSentences(
  rawItems: RawPdfTextItem[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
  defaultLanguage: 'en' | 'ar',
  viewportTransform?: readonly number[],
): PageSentence[] {
  if (pageWidth <= 0 || pageHeight <= 0 || rawItems.length === 0) {
    return [];
  }

  const vt = viewportTransform && viewportTransform.length >= 6
    ? viewportTransform
    : [1, 0, 0, -1, 0, pageHeight];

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

      const [vx, vy] = applyViewportTransform(vt, tx, ty);
      const [vxEnd] = applyViewportTransform(vt, tx + Math.max(item.width, fontHeight * 0.35), ty);

      const leftPx = Math.min(vx, vxEnd);
      const widthPx = Math.abs(vxEnd - vx);
      const topPx = vy - fontHeight * 0.88;
      const heightPx = fontHeight * 1.15;

      const x = clamp01(leftPx / pageWidth);
      const y = clamp01(topPx / pageHeight);
      const width = clamp01(widthPx / pageWidth);
      const height = clamp01(heightPx / pageHeight);

      return { text, box: { x, y, width, height } };
    })
    .filter((x): x is { text: string; box: BoundingBox } => x !== null);

  if (normalizedItems.length === 0) {
    return [];
  }

  // Group items into visual lines by vertical center
  const sortedByY = [...normalizedItems].sort((a, b) => a.box.y - b.box.y);
  const lines: VisualLine[] = [];

  for (const item of sortedByY) {
    const center = item.box.y + item.box.height / 2;
    const match = lines.find(
      (line) => Math.abs(line.yCenter - center) <= Math.max(line.height, item.box.height) * 0.55,
    );

    if (match) {
      match.items.push(item);
      match.yCenter = (match.yCenter + center) / 2;
      match.yTop = Math.min(match.yTop, item.box.y);
      match.yBottom = Math.max(match.yBottom, item.box.y + item.box.height);
      match.height = Math.max(match.height, item.box.height);
    } else {
      lines.push({
        yCenter: center,
        yTop: item.box.y,
        yBottom: item.box.y + item.box.height,
        height: item.box.height,
        items: [item],
      });
    }
  }

  // Sort visual lines top-to-bottom and detect paragraph / heading boundaries
  lines.sort((a, b) => a.yTop - b.yTop);

  const orderedFragments: PositionedFragment[] = [];
  lines.forEach((line, lineIndex) => {
    const prevLine = lineIndex > 0 ? lines[lineIndex - 1] : null;
    const verticalGap = prevLine ? line.yTop - prevLine.yBottom : 0;
    const minHeight = prevLine ? Math.min(prevLine.height, line.height) : line.height;
    const maxHeight = prevLine ? Math.max(prevLine.height, line.height) : line.height;

    const isParagraphGap = prevLine !== null && verticalGap > maxHeight * 0.75;
    const isFontSizeJump = prevLine !== null && minHeight > 0 && (maxHeight - minHeight) / minHeight > 0.25;
    const startsNewBlock = isParagraphGap || isFontSizeJump;

    const lineText = line.items.map((i) => i.text).join(' ');
    const lineLang = detectTextLanguage(lineText, defaultLanguage);
    const ordered = [...line.items].sort((a, b) =>
      lineLang === 'ar' ? b.box.x - a.box.x : a.box.x - b.box.x,
    );

    ordered.forEach((item, itemIdx) => {
      orderedFragments.push({
        text: item.text,
        box: item.box,
        lineIndex,
        language: lineLang,
        startsNewBlock: startsNewBlock && itemIdx === 0,
      });
    });
  });

  // Group fragments into independent paragraphs/blocks so headings never merge with body text
  const blocks: PositionedFragment[][] = [];
  let currentBlock: PositionedFragment[] = [];

  for (const frag of orderedFragments) {
    if (frag.startsNewBlock && currentBlock.length > 0) {
      blocks.push(currentBlock);
      currentBlock = [];
    }
    currentBlock.push(frag);
  }
  if (currentBlock.length > 0) {
    blocks.push(currentBlock);
  }

  const sentences: PageSentence[] = [];
  let sentenceIdx = 0;

  for (const block of blocks) {
    let blockText = '';
    const charMap: IndexedChar[] = [];

    for (const frag of block) {
      const trimmed = frag.text.trim();
      if (!trimmed) continue;

      const prevLine = charMap.length > 0 ? charMap[charMap.length - 1].lineIndex : frag.lineIndex;
      const isLineBreak = frag.lineIndex !== prevLine;

      if (blockText.length > 0) {
        if (isLineBreak && isEnglishHyphenBreak(blockText, trimmed)) {
          blockText = blockText.slice(0, -1);
          charMap.pop();
        } else if (!blockText.endsWith(' ')) {
          blockText += ' ';
          charMap.push({ box: null, lineIndex: frag.lineIndex });
        }
      }

      const len = trimmed.length;
      const charWidth = len > 0 ? frag.box.width / len : frag.box.width;

      for (let c = 0; c < len; c++) {
        const visualSlot = frag.language === 'ar' ? len - 1 - c : c;
        const charBox: BoundingBox = {
          x: frag.box.x + visualSlot * charWidth,
          y: frag.box.y,
          width: charWidth,
          height: frag.box.height,
        };
        blockText += trimmed[c];
        charMap.push({ box: charBox, lineIndex: frag.lineIndex });
      }
    }

    const spans = splitIntoSentenceSpans(blockText);
    for (const span of spans) {
      const text = blockText.slice(span.start, span.end).trim();
      if (!text) continue;

      const sliceChars = charMap.slice(span.start, span.end);
      const boxes = mergeBoxesByLine(sliceChars);
      const language = detectTextLanguage(text, defaultLanguage);

      sentences.push({
        id: `p${pageNumber}-s${sentenceIdx}`,
        pageNumber,
        sentenceIndex: sentenceIdx,
        text,
        language,
        boxes,
      });
      sentenceIdx++;
    }
  }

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
  const prev = text[periodIndex - 1];
  const next = text[periodIndex + 1];
  if (prev && next && /\d/.test(prev) && /\d/.test(next)) {
    return true;
  }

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

    for (let i = windowEnd; i > cursor + 40; i--) {
      if (text[i] === '،' || text[i] === ',' || text[i] === ';') {
        splitAt = i + 1;
        break;
      }
    }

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
    if (!item.box) continue;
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
