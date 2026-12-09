import { describe, expect, it } from 'vitest';
import {
  detectTextLanguage,
  extractPageSentences,
  normalizeTextFragment,
} from './pdfTextMapper';
import type { RawPdfTextItem } from '../types/reader';

function makeItem(str: string, x: number, y: number, width = 80, height = 12): RawPdfTextItem {
  return { str, transform: [12, 0, 0, 12, x, y], width, height };
}

describe('pdfTextMapper', () => {
  it('merges English hyphenated line breaks and maps multi-line boxes', () => {
    const items: RawPdfTextItem[] = [
      makeItem('Software develop-', 50, 700, 140),
      makeItem('ment is fun. Keep reading!', 50, 680, 180),
    ];

    const sentences = extractPageSentences(items, 600, 800, 1, 'en');

    expect(sentences).toHaveLength(2);
    expect(sentences[0].text).toBe('Software development is fun.');
    expect(sentences[0].boxes).toHaveLength(2);
    expect(sentences[1].text).toBe('Keep reading!');
    expect(sentences[1].language).toBe('en');
  });

  it('does not split on English abbreviations or decimals', () => {
    const items: RawPdfTextItem[] = [
      makeItem('Dr. Smith paid 3.14 dollars, e.g. for coffee. Next sentence.', 50, 700, 300),
    ];

    const sentences = extractPageSentences(items, 600, 800, 2, 'en');

    expect(sentences).toHaveLength(2);
    expect(sentences[0].text).toBe('Dr. Smith paid 3.14 dollars, e.g. for coffee.');
    expect(sentences[1].text).toBe('Next sentence.');
  });

  it('orders Arabic RTL items right-to-left and splits on Arabic punctuation', () => {
    // Visual left-to-right order in PDF stream, but Arabic reads right-to-left (higher X first)
    const items: RawPdfTextItem[] = [
      makeItem('جيداً؟ نَعَمْ، إنها رائعة.', 120, 700, 160),
      makeItem('هل تقرأ الكتاب', 320, 700, 140),
    ];

    const sentences = extractPageSentences(items, 600, 800, 3, 'ar');

    expect(sentences).toHaveLength(2);
    expect(sentences[0].text).toBe('هل تقرأ الكتاب جيداً؟');
    expect(sentences[0].language).toBe('ar');
    expect(sentences[1].text).toBe('نَعَمْ، إنها رائعة.');
    expect(sentences[1].language).toBe('ar');
  });

  it('normalizes presentation forms and strips zero-width characters while preserving diacritics', () => {
    const cleaned = normalizeTextFragment('\u200Fكِتَابٌ\u200B   جَمِيلٌ');
    expect(cleaned).toBe('كِتَابٌ جَمِيلٌ');
    expect(detectTextLanguage(cleaned, 'en')).toBe('ar');
  });

  it('splits overly long sentences at natural clause boundaries', () => {
    const longClause =
      'هذا نص عربي طويل جداً يختبر تقسيم الجمل الطويلة عند الفواصل، ' +
      'لكي يبقى كل مقطع صوتي سريعاً ومناسباً للقراءة المتواصلة بدون توقف، ' +
      'مع الحفاظ على المعنى الكامل للجملة أثناء الاستماع والتركيز في الكتاب، ' +
      'وإضافة جزء إضافي لتجاوز الحد الأقصى البالغ مئتين وخمسين حرفاً في الجملة الواحدة.';

    const items = [makeItem(longClause, 50, 700, 500)];
    const sentences = extractPageSentences(items, 600, 800, 1, 'ar');

    expect(sentences.length).toBeGreaterThan(1);
    for (const s of sentences) {
      expect(s.text.length).toBeLessThanOrEqual(260);
    }
  });

  it('applies viewport.transform accurately when PDF has a non-zero CropBox offset', () => {
    // CropBox origin at (36, 36) with viewport size 540x720 => vt = [1, 0, 0, -1, -36, 756]
    const viewportTransform = [1, 0, 0, -1, -36, 756];
    const items: RawPdfTextItem[] = [makeItem('Hello CropBox.', 136, 656, 100, 12)];

    const sentences = extractPageSentences(items, 540, 720, 1, 'en', viewportTransform);

    expect(sentences).toHaveLength(1);
    // vx = 136 - 36 = 100 => 100 / 540
    expect(sentences[0].boxes[0].x).toBeCloseTo(100 / 540, 3);
    // vy = 756 - 656 = 100; top = 100 - 12 * 0.88 = 89.44 => 89.44 / 720
    expect(sentences[0].boxes[0].y).toBeCloseTo((100 - 12 * 0.88) / 720, 3);
  });

  it('separates headings without periods and paragraphs with vertical gaps', () => {
    const items: RawPdfTextItem[] = [
      makeItem("What's New in This Edition", 50, 620, 220, 18),
      makeItem('For the Tenth Edition, we focused on revisions.', 50, 585, 280, 12),
    ];

    const sentences = extractPageSentences(items, 600, 800, 1, 'en');

    expect(sentences).toHaveLength(2);
    expect(sentences[0].text).toBe("What's New in This Edition");
    expect(sentences[1].text).toBe('For the Tenth Edition, we focused on revisions.');
  });
});
