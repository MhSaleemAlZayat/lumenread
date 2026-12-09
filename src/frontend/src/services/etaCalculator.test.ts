import { describe, expect, it } from 'vitest';
import { estimateReadingEta, formatEtaDuration } from './etaCalculator';
import type { PageSentence } from '../types/reader';

function makeSentence(pageNumber: number, index: number, words: number, lang: 'en' | 'ar' = 'en'): PageSentence {
  const token = lang === 'ar' ? 'كلمة' : 'word';
  return {
    id: `p${pageNumber}-s${index}`,
    pageNumber,
    sentenceIndex: index,
    text: Array.from({ length: words }, () => token).join(' '),
    language: lang,
    boxes: [{ x: 0.1, y: 0.2, width: 0.5, height: 0.03 }],
  };
}

describe('etaCalculator', () => {
  it('halves estimated remaining time when speed doubles from 1.0x to 2.0x', () => {
    const sentences = [
      makeSentence(1, 0, 155, 'en'),
      makeSentence(1, 1, 155, 'en'),
    ];

    const normal = estimateReadingEta(sentences, 'p1-s0', 1, 10, 1.0, 'en');
    const double = estimateReadingEta(sentences, 'p1-s0', 1, 10, 2.0, 'en');

    expect(normal.pageMinutes).toBeCloseTo(2.0, 2);
    expect(double.pageMinutes).toBeCloseTo(1.0, 2);
    expect(double.bookMinutes).toBeCloseTo(normal.bookMinutes / 2, 2);
  });

  it('uses Arabic baseline speaking rate (130 WPM) for Arabic books', () => {
    const sentences = [makeSentence(1, 0, 130, 'ar')];

    const eta = estimateReadingEta(sentences, 'p1-s0', 1, 1, 1.0, 'ar');

    expect(eta.pageMinutes).toBeCloseTo(1.0, 2);
    expect(eta.bookMinutes).toBeCloseTo(1.0, 2);
  });

  it('formats durations cleanly in English and Arabic', () => {
    expect(formatEtaDuration(0, 'en')).toBe('< 1m');
    expect(formatEtaDuration(14.2, 'en')).toBe('15m');
    expect(formatEtaDuration(135, 'en')).toBe('2h 15m');
    expect(formatEtaDuration(135, 'ar')).toBe('2 س 15 د');
  });
});
