import { describe, expect, it } from 'vitest';
import { computeSkippedSentenceIds, isStandalonePageNumber } from './smartTextFilter';
import type { PageSentence } from '../types/reader';

function makeSentence(
  pageNumber: number,
  sentenceIndex: number,
  text: string,
  y: number,
  language: 'en' | 'ar' = 'en',
): PageSentence {
  return {
    id: `p${pageNumber}-s${sentenceIndex}`,
    pageNumber,
    sentenceIndex,
    text,
    language,
    boxes: [{ x: 0.1, y, width: 0.5, height: 0.025 }],
  };
}

describe('smartTextFilter', () => {
  it('recognizes Western, Arabic-Indic, and Roman page numbers', () => {
    expect(isStandalonePageNumber('42')).toBe(true);
    expect(isStandalonePageNumber('- 142 -')).toBe(true);
    expect(isStandalonePageNumber('Page 12 of 300')).toBe(true);
    expect(isStandalonePageNumber('١٤٢')).toBe(true);
    expect(isStandalonePageNumber('ص ١٢')).toBe(true);
    expect(isStandalonePageNumber('صفحة ٢٥')).toBe(true);
    expect(isStandalonePageNumber('viii')).toBe(true);
    expect(isStandalonePageNumber('Operating systems are essential.')).toBe(false);
  });

  it('skips margin page numbers and multi-page repeating headers while preserving body text', () => {
    const pages: Record<number, PageSentence[]> = {
      1: [
        makeSentence(1, 0, 'viii Preface', 0.03),
        makeSentence(1, 1, 'Operating systems are an essential part of any computer system.', 0.25),
        makeSentence(1, 2, '1', 0.95),
      ],
      2: [
        makeSentence(2, 0, 'ix Preface', 0.03),
        makeSentence(2, 1, 'Concepts are presented using intuitive descriptions.', 0.25),
        makeSentence(2, 2, '2', 0.95),
      ],
    };

    const skipped = computeSkippedSentenceIds(pages);

    expect(skipped.has('p1-s0')).toBe(true); // repeating top header
    expect(skipped.has('p2-s0')).toBe(true); // repeating top header
    expect(skipped.has('p1-s2')).toBe(true); // bottom page number
    expect(skipped.has('p2-s2')).toBe(true); // bottom page number
    expect(skipped.has('p1-s1')).toBe(false); // body sentence kept
    expect(skipped.has('p2-s1')).toBe(false); // body sentence kept
  });

  it('skips repeating Arabic headers and Arabic-Indic page numbers', () => {
    const pages: Record<number, PageSentence[]> = {
      1: [
        makeSentence(1, 0, 'الفصل الأول — المقدمة', 0.04, 'ar'),
        makeSentence(1, 1, 'هذه جملة أساسية في متن الكتاب يجب قراءتها.', 0.35, 'ar'),
        makeSentence(1, 2, 'ص ١١', 0.94, 'ar'),
      ],
      2: [
        makeSentence(2, 0, 'الفصل الأول — المقدمة', 0.04, 'ar'),
        makeSentence(2, 1, 'جملة أخرى مهمة في الصفحة الثانية.', 0.35, 'ar'),
        makeSentence(2, 2, 'ص ١٢', 0.94, 'ar'),
      ],
    };

    const skipped = computeSkippedSentenceIds(pages);

    expect(skipped.has('p1-s0')).toBe(true);
    expect(skipped.has('p2-s0')).toBe(true);
    expect(skipped.has('p1-s2')).toBe(true);
    expect(skipped.has('p2-s2')).toBe(true);
    expect(skipped.has('p1-s1')).toBe(false);
    expect(skipped.has('p2-s1')).toBe(false);
  });
});
