import { describe, expect, it } from 'vitest';
import {
  assessExtractedTextQuality,
  repairVisualArabicOrder,
} from './arabicTextNormalizer';
import {
  detectTextLanguage,
  extractPageSentences,
  extractPlainPageText,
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

  it('slices bounding boxes proportionally so sentences sharing a line never overlap', () => {
    const items: RawPdfTextItem[] = [
      makeItem('Up until now, you have seen many primitives. I assume', 60, 700, 480, 12),
      makeItem('that you understand async as well. I recommend reading.', 60, 682, 480, 12),
    ];

    const sentences = extractPageSentences(items, 600, 800, 1, 'en');

    expect(sentences).toHaveLength(3);
    expect(sentences[0].text).toBe('Up until now, you have seen many primitives.');
    expect(sentences[1].text).toBe('I assume that you understand async as well.');
    expect(sentences[2].text).toBe('I recommend reading.');

    // Sentence 0 ends before Sentence 1 starts on line 1 (non-overlapping X range)
    const s0EndX = sentences[0].boxes[0].x + sentences[0].boxes[0].width;
    const s1Line1StartX = sentences[1].boxes[0].x;
    expect(s0EndX).toBeLessThanOrEqual(s1Line1StartX + 0.001);

    // Sentence 1 ends on line 2 before Sentence 2 starts on line 2
    const s1Line2EndX = sentences[1].boxes[1].x + sentences[1].boxes[1].width;
    const s2StartX = sentences[2].boxes[0].x;
    expect(s1Line2EndX).toBeLessThanOrEqual(s2StartX + 0.001);
  });

  it('reconstructs glyph-split Arabic Presentation-Form PDF items without spaces between letters', () => {
    // Mirrors real PDF.js output from Hello_World_Channel_Evaluation_AR.pdf (adjacent x coordinates)
    const items: RawPdfTextItem[] = [
      makeItem('Hello World', 202, 759, 93, 14),
      makeItem(' ', 295, 759, 6, 14),
      makeItem('ﺔ', 300, 759, 8, 14),
      makeItem('ﺤ', 308, 759, 10, 14),
      makeItem('ﻔ', 318, 759, 8, 14),
      makeItem('ﺻ', 326, 759, 17, 14),
      makeItem('ة و', 342, 759, 21, 14),
      makeItem('ﺎ', 364, 759, 4, 14),
      makeItem('ﻨ', 368, 759, 6, 14),
      makeItem('ﻗ', 373, 759, 8, 14),
      makeItem(' ', 381, 759, 6, 14),
      makeItem('ﻮ', 386, 759, 8, 14),
      makeItem('ﻤ', 394, 759, 10, 14),
      makeItem('ﻧ', 404, 759, 6, 14),
      makeItem(' ', 409, 759, 6, 14),
      makeItem('ﺔ', 414, 759, 8, 14),
      makeItem('ﻄ', 422, 759, 14, 14),
      makeItem('ﺧ', 436, 759, 10, 14),
      makeItem('و', 446, 759, 8, 14),
      makeItem(' ', 454, 759, 6, 14),
      makeItem('ﻞ', 458, 759, 11, 14),
      makeItem('ﻣ', 469, 759, 10, 14),
      makeItem('ﺎ', 479, 759, 4, 14),
      makeItem('ﺷ', 483, 759, 14, 14),
    ];

    const sentences = extractPageSentences(items, 595, 842, 1, 'ar');

    expect(sentences).toHaveLength(1);
    expect(sentences[0].text).toBe('شامل وخطة نمو قناة وصفحة Hello World');
    expect(sentences[0].language).toBe('ar');
  });

  it('preserves left-to-right order for multi-word English runs embedded in an Arabic line', () => {
    const items: RawPdfTextItem[] = [
      makeItem('اليوم', 80, 700, 40, 12),
      makeItem('Hello', 140, 700, 36, 12),
      makeItem('World', 184, 700, 38, 12),
      makeItem('تقييم قناة', 240, 700, 80, 12),
    ];

    const sentences = extractPageSentences(items, 600, 800, 1, 'ar');

    expect(sentences).toHaveLength(1);
    expect(sentences[0].text).toBe('تقييم قناة Hello World اليوم');
  });

  it('normalizes Presentation-Form Arabic diacritics and strips tatweel without splitting words', () => {
    // U+FE76 (isolated fatha) and U+FC60 (shadda+fatha) normally inject spaces under raw NFKC
    const raw = 'ﻛ\uFE76ﺘ\u0640\u0640\u0640ﺎب\uFC60';
    const cleaned = normalizeTextFragment(raw);

    expect(cleaned).not.toContain(' ');
    expect(cleaned).not.toContain('\u0640');
    expect(cleaned).toBe('كَتابَّ');
    // Strips U+FFFD replacement chars and PUA glyphs that destabilize Piper VITS vocoders
    expect(normalizeTextFragment('و\uFFFDفذة الفرص\uE001')).toBe('وفذة الفرص');
  });

  it('repairs visually reversed Presentation-Form Arabic runs without altering logical text', () => {
    // Visually reversed: final ﺔ + medial ﺤ + medial ﻔ + initial ﺻ -> logical ﺻﻔﺤﺔ -> صفحة
    expect(normalizeTextFragment('ﺔﺤﻔﺻ')).toBe('صفحة');
    // Already logical Presentation-Form stays logical
    expect(normalizeTextFragment('ﺻﻔﺤﺔ')).toBe('صفحة');
    // Reversed 2-glyph pair after Lam-Alef ligature or word start (e.g. لإثارة، بالمقابل، وثائق)
    expect(normalizeTextFragment('ﻹﺎﺛرة')).toBe('لإثارة');
    expect(normalizeTextFragment('ﺎﺑ\uFCCC\uFED8\uFE8E\uFE91\uFEDE')).toBe('بالمقابل');
    expect(normalizeTextFragment('و\uFE8E\uFE9B\uFE8C\uFED6')).toBe('وثائق');
    // Valid logical medial -> final -> initial -> final (`قابل`) must NEVER be reversed
    expect(normalizeTextFragment('\uFED8\uFE8E\uFE91\uFEDE')).toBe('قابل');
    // Standard Arabic (U+0600-U+06FF) is never reversed
    expect(repairVisualArabicOrder('ة و')).toBe('ة و');
    expect(repairVisualArabicOrder('ات والإ')).toBe('ات والإ');
  });

  it('expands Arabic Presentation Forms-A ligatures cleanly after pdf.js disableNormalization', () => {
    // Matches real output from page.getTextContent({ disableNormalization: true })
    const items: RawPdfTextItem[] = [
      makeItem('اﺳﺘﻐﻠﺖ اﻷوﺳﺎط اﻹﺳﺮاﺋﻴﻠﻴﺔ اﻟﺘﺤﻀ\uFC91ات \uFCCDﺬﻩ ا\uFCCCﻔﺎوﺿﺎت ﻹﺎﺛرة ﻣﻮﺿﻮ', 226.4, 603.8, 301.3, 18),
      makeItem('ع أراﺿﻲ "اﻟﻜ\uFC91ﻳﻦ', 150.1, 603.8, 80, 18),
      makeItem(' ', 148.8, 603.8, 0.1, 18),
      makeItem('ﻛﺎ\uFCDDﻴﺖ" \uFC32 ﺣﻮران', 67.7, 603.8, 81.2, 18),
      makeItem('وا\uFCC9ﻮﻻن،', 388.7, 572.9, 139.1, 18),
    ];

    const sentences = extractPageSentences(items, 595, 842, 26, 'ar');

    expect(sentences).toHaveLength(1);
    expect(sentences[0].text).toBe(
      'استغلت الأوساط الإسرائيلية التحضيرات لهذه المفاوضات لإثارة موضوع أراضي "الكيرين كايميت" في حوران والجولان،',
    );
  });

  it('separates short paragraph-ending lines with footnote numbers from the next paragraph', () => {
    const items: RawPdfTextItem[] = [
      makeItem('بديلة، على سبيل المثال أراضٍ تضمن السيطرة على مصادر المياه وتمنع السوريين من الوصول إلى بحيرة', 68, 696.7, 459.7, 18),
      makeItem('طبرية"', 501.3, 665.8, 26.5, 18),
      makeItem('.', 496.6, 665.8, 5, 18),
      makeItem('24', 487.1, 670.8, 9.1, 9),
      makeItem('وعشية المفاوضات التي دارت بين إسرائيل وسورية.', 228, 634.8, 285, 18),
    ];

    const sentences = extractPageSentences(items, 595, 842, 26, 'ar');
    const nextPara = sentences.find((s) => s.text.includes('وعشية المفاوضات'));

    expect(nextPara).toBeDefined();
    expect(nextPara?.text.startsWith('وعشية المفاوضات')).toBe(true);
    expect(nextPara?.text).not.toContain('24');
  });

  it('detects corrupted ToUnicode CMap / mojibake text layers without false positives', () => {
    expect(
      assessExtractedTextQuality(['تقييم شامل وخطة نمو قناة وصفحة Hello World'], 'ar').isLikelyCorrupted,
    ).toBe(false);

    expect(
      assessExtractedTextQuality(['\uE001\uE002\uE003\uE004\uFFFD'.repeat(10)], 'ar'),
    ).toEqual({ isLikelyCorrupted: true, reason: 'pua_or_replacement' });

    expect(
      assessExtractedTextQuality(['ÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞß'], 'ar'),
    ).toEqual({ isLikelyCorrupted: true, reason: 'arabic_mojibake' });
  });

  it('extractPlainPageText reconstructs multi-line glyph-split Arabic text cleanly for metadata extraction', () => {
    const items: RawPdfTextItem[] = [
      // Line 1: تأليف: أحمد أمين
      makeItem('ﻦ', 310, 720, 7, 12),
      makeItem('ﻴ', 317, 720, 5, 12),
      makeItem('ﻣ', 322, 720, 7, 12),
      makeItem('أ', 329, 720, 5, 12),
      makeItem(' ', 334, 720, 5, 12),
      makeItem('ﺪ', 339, 720, 6, 12),
      makeItem('ﻤ', 345, 720, 7, 12),
      makeItem('ﺣ', 352, 720, 8, 12),
      makeItem('أ', 360, 720, 5, 12),
      makeItem(' ', 365, 720, 5, 12),
      makeItem(':', 370, 720, 4, 12),
      makeItem('ﻒ', 374, 720, 8, 12),
      makeItem('ﻴ', 382, 720, 5, 12),
      makeItem('ﻟ', 387, 720, 6, 12),
      makeItem('ﺄ', 393, 720, 5, 12),
      makeItem('ﺗ', 398, 720, 8, 12),
    ];

    const plain = extractPlainPageText(items, 595, 842, 'ar');

    expect(plain).toContain('تأليف');
    expect(plain).toContain('أحمد أمين');
    expect(plain).not.toContain('أ ح م د');
  });
});
