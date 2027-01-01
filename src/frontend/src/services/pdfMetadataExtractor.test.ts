import { describe, expect, it } from 'vitest';
import {
  detectBookLanguageFromText,
  extractAuthorFromText,
  extractEditionFromText,
  extractIsbnFromText,
  extractPublishedDateFromText,
  extractPublisherFromText,
  inferCategoryFromContent,
  mergeExtractedMetadata,
  normalizeArabicDigits,
  parsePdfDate,
} from './pdfMetadataExtractor';

describe('pdfMetadataExtractor', () => {
  it('normalizes Arabic-Indic digits', () => {
    expect(normalizeArabicDigits('٢٠٢٤-٠٥-١٢')).toBe('2024-05-12');
  });

  it('parses PDF D: dates and ISO dates', () => {
    expect(parsePdfDate('D:20220415120000Z')).toBe('2022-04-15');
    expect(parsePdfDate('D:202107')).toBe('2021-07');
    expect(parsePdfDate('2023-11-02T08:00:00Z')).toBe('2023-11-02');
    expect(parsePdfDate('Published 1998')).toBe('1998');
    expect(parsePdfDate('')).toBeUndefined();
  });

  it('detects English and Arabic book languages from text', () => {
    expect(
      detectBookLanguageFromText('Introduction to Algorithms and Data Structures in Modern Software'),
    ).toBe('en');
    expect(
      detectBookLanguageFromText('مقدمة في الفلسفة والمنطق والأخلاق وتاريخ الفكر الإنساني'),
    ).toBe('ar');
    expect(detectBookLanguageFromText('12345')).toBeUndefined();
  });

  it('extracts ISBN-13 and ISBN-10 from front matter', () => {
    expect(extractIsbnFromText('Library of Congress. ISBN-13: 978-0-262-04630-5. All rights reserved.')).toBe(
      '978-0-262-04630-5',
    );
    expect(extractIsbnFromText('ISBN: 0-201-63361-2')).toBe('0-201-63361-2');
    expect(extractIsbnFromText('ISBN: 1234')).toBeUndefined();
  });

  it('extracts English and Arabic edition and version numbers', () => {
    expect(extractEditionFromText('Introduction to Algorithms, Fourth Edition')).toBe('Fourth Edition');
    expect(extractEditionFromText('Clean Code 2nd Edition')).toBe('2nd Edition');
    expect(extractEditionFromText('Documentation Version 2.4.1')).toBe('Version 2.4.1');
    expect(extractEditionFromText('الطبعة الثالثة - دار الشروق')).toBe('الطبعة الثالثة');
  });

  it('extracts publication date, publisher, and author from front matter', () => {
    const frontMatter = `
      Introduction to Algorithms
      Author: Thomas H. Cormen
      Copyright © 2022 by Massachusetts Institute of Technology
      Published by MIT Press.
    `;
    expect(extractPublishedDateFromText(frontMatter)).toBe('2022');
    expect(extractPublisherFromText(frontMatter)).toBe('MIT Press');
    expect(extractAuthorFromText(frontMatter)).toBe('Thomas H. Cormen');
  });

  it('extracts Arabic publisher, date, and author heuristics', () => {
    const arabicFrontMatter = `
      مقدمة في الفلسفة
      تأليف: أحمد أمين
      دار الشروق للنشر
      سنة النشر: ٢٠٢١
    `;
    expect(extractAuthorFromText(arabicFrontMatter)).toBe('أحمد أمين');
    expect(extractPublisherFromText(arabicFrontMatter)).toBe('دار الشروق للنشر');
    expect(extractPublishedDateFromText(arabicFrontMatter)).toBe('2021');
  });

  it('infers categories from English and Arabic content', () => {
    expect(
      inferCategoryFromContent(
        'Dynamic programming, graph theory, sorting algorithms, and Big-O complexity analysis',
      ),
    ).toBe('Algorithms');
    expect(
      inferCategoryFromContent(
        'Clinical medicine, human anatomy, pathology, and pharmacology handbook',
      ),
    ).toBe('Medical');
    expect(
      inferCategoryFromContent(
        'دراسة في الفلسفة والمنطق والأخلاق عند ابن رشد والفارابي',
      ),
    ).toBe('Philosophy');
    expect(inferCategoryFromContent('Short random note')).toBeUndefined();
  });

  it('merges PDF info dictionary, XMP, and front-matter heuristics cleanly', () => {
    const merged = mergeExtractedMetadata({
      info: {
        Title: 'Introduction to Algorithms',
        Author: 'Thomas H. Cormen',
        Subject: 'Algorithms and Data Structures',
        Keywords: 'algorithms, dynamic programming, graph theory',
        CreationDate: 'D:20220310000000Z',
      },
      frontMatterText: `
        Introduction to Algorithms
        4th Edition
        Published by MIT Press
        Copyright © 2022
        ISBN-13: 978-0262046305
        Comprehensive coverage of dynamic programming and graph theory algorithms.
      `,
      pageCount: 1312,
      fallbackFileName: 'clrs.pdf',
    });

    expect(merged.title).toBe('Introduction to Algorithms');
    expect(merged.language).toBe('en');
    expect(merged.pageCount).toBe(1312);
    expect(merged.category).toBe('Algorithms');
    expect(merged.author).toBe('Thomas H. Cormen');
    expect(merged.publisher).toBe('MIT Press');
    expect(merged.publishedDate).toBe('2022');
    expect(merged.edition).toBe('4th Edition');
    expect(merged.isbn).toBe('978-0262046305');
    expect(merged.description).toBe('Algorithms and Data Structures');
    expect(merged.tags).toBe('algorithms, dynamic programming, graph theory');
    expect(merged.extractedFieldCount).toBe(11);
  });
});
