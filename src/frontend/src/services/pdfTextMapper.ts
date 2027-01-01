import type { BoundingBox, PageSentence, RawPdfTextItem } from '../types/reader';
import { normalizePdfTextFragment } from './arabicTextNormalizer';

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_OR_DIGIT_REGEX = /[A-Za-z0-9]/;
const COMBINING_ARABIC_MARK_START = /^[\u064B-\u065F\u0670]/;
const TRAILING_PUNCT_NEEDS_SPACE = /[.!?:;،؛؟]$/;
const LEADING_WORD_CHAR = /^[A-Za-z0-9\u0600-\u06FF]/;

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
const WORD_GAP_FONT_RATIO = 0.16;

type ScriptKind = 'ar' | 'en' | 'other';

interface NormalizedLineItem {
  text: string;
  isWhitespace: boolean;
  hasLeadingSpace: boolean;
  hasTrailingSpace: boolean;
  box: BoundingBox;
  fontHeightNormX: number;
  script: ScriptKind;
  dir?: string;
}

interface PositionedFragment {
  text: string;
  box: BoundingBox;
  lineIndex: number;
  language: 'en' | 'ar';
  startsNewBlock: boolean;
  precededBySpace: boolean;
  hasLeadingSpace: boolean;
  hasTrailingSpace: boolean;
  fontHeightNormX: number;
  script: ScriptKind;
  progression: 'rtl' | 'ltr';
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
  items: NormalizedLineItem[];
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
  return normalizePdfTextFragment(raw);
}

function classifyScript(text: string): ScriptKind {
  let hasArabic = false;
  let hasLatinOrDigit = false;
  for (const ch of text) {
    if (ARABIC_CHAR_REGEX.test(ch)) {
      hasArabic = true;
    } else if (LATIN_OR_DIGIT_REGEX.test(ch)) {
      hasLatinOrDigit = true;
    }
  }
  if (hasArabic && !hasLatinOrDigit) return 'ar';
  if (hasLatinOrDigit && !hasArabic) return 'en';
  if (hasArabic) return 'ar';
  return 'other';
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

interface OrderedLineItem {
  item: NormalizedLineItem;
  progression: 'rtl' | 'ltr';
}

/**
 * Orders items on a single visual line according to line base direction while keeping
 * embedded opposite-direction multi-token runs (e.g. English words inside an Arabic line)
 * in their own natural reading order.
 */
function orderLineItems(items: NormalizedLineItem[], lineLang: 'en' | 'ar'): OrderedLineItem[] {
  if (lineLang === 'ar') {
    // RTL base direction: sort by right edge descending (tie-break by left edge descending)
    const rtlSorted = [...items].sort((a, b) => {
      const rightDiff = b.box.x + b.box.width - (a.box.x + a.box.width);
      if (Math.abs(rightDiff) > 1e-5) return rightDiff;
      return b.box.x - a.box.x;
    });

    const result: OrderedLineItem[] = rtlSorted.map((item) => ({
      item,
      progression: 'rtl',
    }));

    // Reorder contiguous embedded LTR runs (2+ non-whitespace LTR tokens) left-to-right
    let i = 0;
    while (i < result.length) {
      if (!result[i].item.isWhitespace && result[i].item.script === 'en') {
        let j = i;
        let lastNonWsEn = i;
        let enCount = 0;
        while (j < result.length) {
          const cur = result[j].item;
          if (cur.script === 'en') {
            enCount++;
            lastNonWsEn = j;
            j++;
          } else if (cur.isWhitespace || cur.script === 'other') {
            j++;
          } else {
            break;
          }
        }

        if (enCount >= 2) {
          const slice = result.slice(i, lastNonWsEn + 1);
          slice.sort((a, b) => a.item.box.x - b.item.box.x);
          for (let k = 0; k < slice.length; k++) {
            result[i + k] = { item: slice[k].item, progression: 'ltr' };
          }
        }
        i = lastNonWsEn + 1;
      } else {
        i++;
      }
    }

    return result;
  }

  // LTR base direction: sort by left edge ascending
  const ltrSorted = [...items].sort((a, b) => a.box.x - b.box.x);
  const result: OrderedLineItem[] = ltrSorted.map((item) => ({
    item,
    progression: 'ltr',
  }));

  // Reorder contiguous embedded Arabic runs (2+ non-whitespace Arabic tokens) right-to-left
  let i = 0;
  while (i < result.length) {
    if (!result[i].item.isWhitespace && result[i].item.script === 'ar') {
      let j = i;
      let lastNonWsAr = i;
      let arCount = 0;
      while (j < result.length) {
        const cur = result[j].item;
        if (cur.script === 'ar') {
          arCount++;
          lastNonWsAr = j;
          j++;
        } else if (cur.isWhitespace || cur.script === 'other') {
          j++;
        } else {
          break;
        }
      }

      if (arCount >= 2) {
        const slice = result.slice(i, lastNonWsAr + 1);
        slice.sort((a, b) => b.item.box.x + b.item.box.width - (a.item.box.x + a.item.box.width));
        for (let k = 0; k < slice.length; k++) {
          result[i + k] = { item: slice[k].item, progression: 'rtl' };
        }
      }
      i = lastNonWsAr + 1;
    } else {
      i++;
    }
  }

  return result;
}

function shouldInsertSpaceBetweenFragments(
  prevFrag: PositionedFragment,
  frag: PositionedFragment,
  trimmedNext: string,
): boolean {
  // Never separate a combining diacritic from its base letter
  if (COMBINING_ARABIC_MARK_START.test(trimmedNext)) {
    return false;
  }

  if (frag.precededBySpace || prevFrag.hasTrailingSpace || frag.hasLeadingSpace) {
    return true;
  }

  const sameLtrProgression = prevFrag.progression === 'ltr' && frag.progression === 'ltr';
  const gap = sameLtrProgression
    ? frag.box.x - (prevFrag.box.x + prevFrag.box.width)
    : prevFrag.box.x - (frag.box.x + frag.box.width);

  const refFontHeight = Math.min(prevFrag.fontHeightNormX, frag.fontHeightNormX);
  const gapThreshold = refFontHeight * WORD_GAP_FONT_RATIO;

  if (gap > gapThreshold) {
    return true;
  }

  // Insert space on script transitions (Arabic <-> English/digits) unless glyphs clearly overlap
  const isScriptBoundary =
    (prevFrag.script === 'ar' && frag.script === 'en') ||
    (prevFrag.script === 'en' && frag.script === 'ar');
  if (isScriptBoundary && gap >= -gapThreshold * 0.25) {
    return true;
  }

  // Preserve space after terminal/clause punctuation when followed by a word character
  const prevTrimmed = prevFrag.text.trim();
  if (
    TRAILING_PUNCT_NEEDS_SPACE.test(prevTrimmed) &&
    LEADING_WORD_CHAR.test(trimmedNext) &&
    gap >= -gapThreshold * 0.1
  ) {
    return true;
  }

  return false;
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
    .map((item): NormalizedLineItem | null => {
      if (!item.str) return null;

      const isWhitespace = item.str.trim().length === 0;
      const hasLeadingSpace = /^\s/.test(item.str);
      const hasTrailingSpace = /\s$/.test(item.str);
      const text = isWhitespace ? ' ' : normalizeTextFragment(item.str);
      if (!isWhitespace && !text.trim()) return null;

      const tx = item.transform[4] ?? 0;
      const ty = item.transform[5] ?? 0;
      const fontHeight =
        item.height > 0
          ? item.height
          : Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0) || 12;

      const [vx, vy] = applyViewportTransform(vt, tx, ty);
      const widthUnits = item.width > 0 ? item.width : isWhitespace ? fontHeight * 0.25 : fontHeight * 0.35;
      const [vxEnd] = applyViewportTransform(vt, tx + widthUnits, ty);

      const leftPx = Math.min(vx, vxEnd);
      const widthPx = Math.abs(vxEnd - vx);
      const topPx = vy - fontHeight * 0.88;
      const heightPx = fontHeight * 1.15;

      const x = clamp01(leftPx / pageWidth);
      const y = clamp01(topPx / pageHeight);
      const width = clamp01(widthPx / pageWidth);
      const height = clamp01(heightPx / pageHeight);

      return {
        text,
        isWhitespace,
        hasLeadingSpace,
        hasTrailingSpace,
        box: { x, y, width, height },
        fontHeightNormX: fontHeight / pageWidth,
        script: isWhitespace ? 'other' : classifyScript(text),
        dir: item.dir,
      };
    })
    .filter((x): x is NormalizedLineItem => x !== null);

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

  // Keep only lines with at least one non-whitespace item and sort top-to-bottom
  const nonEmptyLines = lines
    .filter((line) => line.items.some((i) => !i.isWhitespace))
    .sort((a, b) => a.yTop - b.yTop);

  // Measure horizontal span of each line so short paragraph-ending lines (e.g. ending with
  // a period + superscript footnote number) cleanly start a new block on the next line.
  const lineWidths = nonEmptyLines.map((line) => {
    const nonWs = line.items.filter((i) => !i.isWhitespace);
    let minX = 1;
    let maxX = 0;
    for (const item of nonWs) {
      minX = Math.min(minX, item.box.x);
      maxX = Math.max(maxX, item.box.x + item.box.width);
    }
    return Math.max(0, maxX - minX);
  });
  const maxPageLineWidth = lineWidths.reduce((max, w) => Math.max(max, w), 0);

  const orderedFragments: PositionedFragment[] = [];
  nonEmptyLines.forEach((line, lineIndex) => {
    const prevLine = lineIndex > 0 ? nonEmptyLines[lineIndex - 1] : null;
    const verticalGap = prevLine ? line.yTop - prevLine.yBottom : 0;
    const minHeight = prevLine ? Math.min(prevLine.height, line.height) : line.height;
    const maxHeight = prevLine ? Math.max(prevLine.height, line.height) : line.height;

    const isParagraphGap = prevLine !== null && verticalGap > maxHeight * 0.75;
    const isFontSizeJump = prevLine !== null && minHeight > 0 && (maxHeight - minHeight) / minHeight > 0.25;
    const prevLineText = prevLine
      ? prevLine.items
          .filter((i) => !i.isWhitespace)
          .map((i) => i.text)
          .join('')
      : '';
    const isShortParagraphEndingLine =
      prevLine !== null &&
      maxPageLineWidth > 0.35 &&
      lineWidths[lineIndex - 1] < maxPageLineWidth * 0.6 &&
      /[.!؟:]/.test(prevLineText);
    const startsNewBlock = isParagraphGap || isFontSizeJump || isShortParagraphEndingLine;

    const lineText = line.items
      .filter((i) => !i.isWhitespace)
      .map((i) => i.text)
      .join(' ');
    const lineLang = detectTextLanguage(lineText, defaultLanguage);
    const ordered = orderLineItems(line.items, lineLang);

    let pendingExplicitSpace = false;
    let emittedOnLine = 0;

    for (const { item, progression } of ordered) {
      if (item.isWhitespace) {
        if (emittedOnLine > 0) {
          pendingExplicitSpace = true;
        }
        continue;
      }

      orderedFragments.push({
        text: item.text,
        box: item.box,
        lineIndex,
        language: lineLang,
        startsNewBlock: startsNewBlock && emittedOnLine === 0,
        precededBySpace: pendingExplicitSpace,
        hasLeadingSpace: item.hasLeadingSpace,
        hasTrailingSpace: item.hasTrailingSpace,
        fontHeightNormX: item.fontHeightNormX,
        script: item.script,
        progression,
      });
      pendingExplicitSpace = false;
      emittedOnLine++;
    }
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
    let prevFrag: PositionedFragment | null = null;

    for (const frag of block) {
      const trimmed = frag.text.trim();
      if (!trimmed) continue;

      const isLineBreak = prevFrag !== null && frag.lineIndex !== prevFrag.lineIndex;

      if (blockText.length > 0 && prevFrag !== null) {
        if (isLineBreak) {
          if (isEnglishHyphenBreak(blockText, trimmed)) {
            blockText = blockText.slice(0, -1);
            charMap.pop();
          } else if (!blockText.endsWith(' ')) {
            blockText += ' ';
            charMap.push({ box: null, lineIndex: frag.lineIndex });
          }
        } else if (
          !blockText.endsWith(' ') &&
          shouldInsertSpaceBetweenFragments(prevFrag, frag, trimmed)
        ) {
          blockText += ' ';
          charMap.push({ box: null, lineIndex: frag.lineIndex });
        }
      }

      const len = trimmed.length;
      const charWidth = len > 0 ? frag.box.width / len : frag.box.width;

      for (let c = 0; c < len; c++) {
        const visualSlot = frag.progression === 'rtl' ? len - 1 - c : c;
        const charBox: BoundingBox = {
          x: frag.box.x + visualSlot * charWidth,
          y: frag.box.y,
          width: charWidth,
          height: frag.box.height,
        };
        blockText += trimmed[c];
        charMap.push({ box: charBox, lineIndex: frag.lineIndex });
      }

      prevFrag = frag;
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

/**
 * Reconstructs clean plain text for a page using the same gap-aware, BiDi-safe
 * pipeline used for TTS synthesis (reused by metadata extraction).
 */
export function extractPlainPageText(
  rawItems: RawPdfTextItem[],
  pageWidth: number,
  pageHeight: number,
  defaultLanguage: 'en' | 'ar' = 'en',
  viewportTransform?: readonly number[],
): string {
  return extractPageSentences(rawItems, pageWidth, pageHeight, 1, defaultLanguage, viewportTransform)
    .map((s) => s.text)
    .join('\n');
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
