import * as pdfjsLib from 'pdfjs-dist';
import type { BookCategoryPreset, BookLanguageCode } from '../types/library';
import type { RawPdfTextItem } from '../types/reader';
import { extractPlainPageText } from './pdfTextMapper';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export interface ExtractedBookMetadata {
  title?: string;
  language?: BookLanguageCode;
  pageCount?: number;
  category?: string;
  author?: string;
  publisher?: string;
  publishedDate?: string;
  edition?: string;
  isbn?: string;
  description?: string;
  tags?: string;
  extractedFieldCount: number;
}

export interface PdfInfoDictionary {
  Title?: unknown;
  Author?: unknown;
  Subject?: unknown;
  Keywords?: unknown;
  Creator?: unknown;
  Producer?: unknown;
  CreationDate?: unknown;
  ModDate?: unknown;
}

function isRawTextItem(item: unknown): item is RawPdfTextItem {
  if (typeof item !== 'object' || item === null) return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.str === 'string' &&
    Array.isArray(candidate.transform) &&
    typeof candidate.width === 'number' &&
    typeof candidate.height === 'number'
  );
}

const MAX_FRONT_MATTER_PAGES = 5;

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

const KNOWN_PUBLISHERS = [
  "O'Reilly Media",
  "O'Reilly",
  'MIT Press',
  'Springer',
  'Cambridge University Press',
  'Oxford University Press',
  'Addison-Wesley',
  'Pearson',
  'Wiley',
  'Manning Publications',
  'Manning',
  'Packt Publishing',
  'Packt',
  'Penguin',
  'HarperCollins',
  'Elsevier',
  'McGraw-Hill',
  'No Starch Press',
  'Pragmatic Bookshelf',
  'Routledge',
  'CRC Press',
  'Academic Press',
  'Apress',
];

const CATEGORY_KEYWORDS: Record<BookCategoryPreset, string[]> = {
  Algorithms: [
    'algorithm',
    'algorithms',
    'data structure',
    'data structures',
    'dynamic programming',
    'graph theory',
    'big-o',
    'complexity',
    'sorting',
    'binary tree',
    'recursion',
    'np-complete',
    'خوارزمية',
    'خوارزميات',
    'هياكل البيانات',
    'تعقيد زمني',
  ],
  'Computer Science': [
    'software engineering',
    'computer science',
    'programming',
    'compiler',
    'operating system',
    'distributed systems',
    'database',
    'machine learning',
    'artificial intelligence',
    'neural network',
    'cybersecurity',
    'architecture',
    'microservices',
    'برمجة',
    'علوم الحاسوب',
    'هندسة البرمجيات',
    'الذكاء الاصطناعي',
    'قواعد البيانات',
  ],
  Philosophy: [
    'philosophy',
    'philosophical',
    'epistemology',
    'metaphysics',
    'ethics',
    'stoicism',
    'ontology',
    'existentialism',
    'phenomenology',
    'socrates',
    'plato',
    'aristotle',
    'kant',
    'nietzsche',
    'فلسفة',
    'الفلسفة',
    'المنطق',
    'الميتافيزيقا',
    'الأخلاق',
    'ابن رشد',
    'الفارابي',
  ],
  Medical: [
    'medicine',
    'medical',
    'clinical',
    'anatomy',
    'physiology',
    'pathology',
    'pharmacology',
    'diagnosis',
    'cardiology',
    'neurology',
    'surgery',
    'pediatrics',
    'immunology',
    'oncology',
    'therapy',
    'الطب',
    'طبي',
    'التشريح',
    'الأمراض',
    'الأدوية',
    'السريري',
    'الصحة',
  ],
  Science: [
    'physics',
    'chemistry',
    'biology',
    'quantum',
    'relativity',
    'genetics',
    'astronomy',
    'cosmology',
    'thermodynamics',
    'molecular',
    'ecology',
    'evolution',
    'scientific',
    'الفيزياء',
    'الكيمياء',
    'الأحياء',
    'العلوم',
    'الفلك',
    'الوراثة',
  ],
  Mathematics: [
    'mathematics',
    'calculus',
    'linear algebra',
    'differential equations',
    'probability',
    'statistics',
    'number theory',
    'topology',
    'geometry',
    'theorem',
    'proof',
    'الرياضيات',
    'الجبر',
    'التفاضل',
    'التكامل',
    'الاحتمالات',
    'الإحصاء',
    'الهندسة الرياضية',
  ],
  Engineering: [
    'engineering',
    'mechanical',
    'electrical',
    'civil engineering',
    'aerospace',
    'robotics',
    'circuits',
    'control systems',
    'signal processing',
    'materials science',
    'الهندسة',
    'الميكانيك',
    'الكهرباء',
    'الإلكترونيات',
    'الروبوتات',
  ],
  History: [
    'history',
    'historical',
    'civilization',
    'empire',
    'century',
    'dynasty',
    'archaeology',
    'revolution',
    'medieval',
    'ancient',
    'تاريخ',
    'التاريخ',
    'الحضارة',
    'الدولة',
    'العصور',
    'الفتوحات',
    'مقدمة ابن خلدون',
  ],
  Literature: [
    'novel',
    'poetry',
    'fiction',
    'literature',
    'anthology',
    'short stories',
    'literary',
    'tragedy',
    'comedy',
    'narrator',
    'رواية',
    'أدب',
    'الأدب',
    'شعر',
    'ديوان',
    'قصص',
    'مقامات',
  ],
  Psychology: [
    'psychology',
    'cognitive',
    'behavioral',
    'neuroscience',
    'mental health',
    'psychotherapy',
    'consciousness',
    'perception',
    'memory',
    'trauma',
    'علم النفس',
    'نفسي',
    'السلوك',
    'الإدراك',
    'العقل',
  ],
  Business: [
    'business',
    'economics',
    'finance',
    'marketing',
    'management',
    'entrepreneurship',
    'strategy',
    'investing',
    'accounting',
    'leadership',
    'startup',
    'الأعمال',
    'الاقتصاد',
    'الإدارة',
    'التسويق',
    'المالية',
    'الاستثمار',
    'القيادة',
  ],
  Law: [
    'law',
    'legal',
    'constitution',
    'jurisprudence',
    'statute',
    'litigation',
    'contract law',
    'international law',
    'القانون',
    'قانوني',
    'الدستور',
    'التشريع',
    'القضاء',
  ],
  Religion: [
    'theology',
    'religion',
    'scripture',
    'tafsir',
    'hadith',
    'fiqh',
    'islamic',
    'spirituality',
    'تفسير',
    'الحديث',
    'الفقه',
    'العقيدة',
    'السيرة',
    'الإسلام',
    'الدين',
  ],
  Art: [
    'art history',
    'painting',
    'sculpture',
    'typography',
    'graphic design',
    'photography',
    'aesthetics',
    'architecture design',
    'الفن',
    'الفنون',
    'التصميم',
    'الرسم',
    'الجمال',
  ],
  'Self-Help': [
    'self-help',
    'productivity',
    'habits',
    'mindfulness',
    'personal growth',
    'self-improvement',
    'time management',
    'focus',
    'تطوير الذات',
    'العادات',
    'الإنتاجية',
    'النجاح',
    'إدارة الوقت',
  ],
  General: [],
};

function cleanString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  // Ignore common placeholder PDF metadata strings
  if (/^(untitled|unknown|none|n\/a|microsoft word|document\d*)$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function normalizeArabicDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (digit) => ARABIC_INDIC_MAP[digit] ?? digit);
}

export function parsePdfDate(raw?: unknown): string | undefined {
  const str = cleanString(raw);
  if (!str) return undefined;
  const normalized = normalizeArabicDigits(str);

  // PDF format: D:20220415120000Z or D:202204 or D:2022
  const pdfMatch = normalized.match(/^D:(\d{4})(\d{2})?(\d{2})?/);
  if (pdfMatch) {
    const year = Number(pdfMatch[1]);
    if (year >= 1450 && year <= 2099) {
      if (pdfMatch[2] && pdfMatch[3]) return `${pdfMatch[1]}-${pdfMatch[2]}-${pdfMatch[3]}`;
      if (pdfMatch[2]) return `${pdfMatch[1]}-${pdfMatch[2]}`;
      return pdfMatch[1];
    }
  }

  // ISO format: 2022-04-15...
  const isoMatch = normalized.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    if (year >= 1450 && year <= 2099) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
  }

  const yearMatch = normalized.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return yearMatch?.[1];
}

export function detectBookLanguageFromText(text: string): BookLanguageCode | undefined {
  if (!text) return undefined;
  const arabicMatches = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) ?? [];
  const latinMatches = text.match(/[A-Za-z]/g) ?? [];
  const total = arabicMatches.length + latinMatches.length;
  if (total < 10) return undefined;

  const arabicRatio = arabicMatches.length / total;
  if (arabicRatio >= 0.3 && arabicMatches.length >= 10) {
    return 'ar';
  }
  if (latinMatches.length >= 10) {
    return 'en';
  }
  return undefined;
}

export function extractIsbnFromText(text: string): string | undefined {
  if (!text) return undefined;
  const normalized = normalizeArabicDigits(text);
  const regex = /ISBN(?:-1[03])?\s*[:#]?\s*([0-9Xx][- 0-9Xx]{8,17}[0-9Xx])/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    const candidate = match[1].trim().replace(/\s+/g, '-');
    const digitsOnly = candidate.replace(/[^0-9Xx]/g, '');
    if (digitsOnly.length === 13 || digitsOnly.length === 10) {
      return candidate;
    }
  }
  return undefined;
}

export function extractEditionFromText(text: string): string | undefined {
  if (!text) return undefined;
  const normalized = normalizeArabicDigits(text);

  const enEdition = normalized.match(
    /\b((?:\d{1,2}(?:st|nd|rd|th)|First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Revised|Updated|Expanded|International)\s+Edition)\b/i,
  );
  if (enEdition) return enEdition[1].trim();

  const versionMatch = normalized.match(/\b((?:Version|Ver\.?|Release|v)\s*\d+(?:\.\d+){0,2})\b/i);
  if (versionMatch) return versionMatch[1].trim();

  const arEdition = normalized.match(
    /(الطبعة\s+(?:الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة|\d{1,2})|الإصدار\s+\d+(?:\.\d+)*)/,
  );
  if (arEdition) return arEdition[1].trim();

  return undefined;
}

export function extractPublishedDateFromText(text: string): string | undefined {
  if (!text) return undefined;
  const normalized = normalizeArabicDigits(text);

  const patterns = [
    /(?:Copyright|©|\(c\))\s*(?:by\s+[^\n\r]{0,50}?)?\b(1[5-9]\d{2}|20\d{2})\b/i,
    /(?:First\s+published|Published(?:\s+in)?|Publication\s+Date)\s*[:-]?\s*(?:[A-Za-z]+\s+)?\b(1[5-9]\d{2}|20\d{2})\b/i,
    /(?:سنة\s+النشر|تاريخ\s+النشر|حقوق\s+الطبع[^\n\r]{0,30}?)\s*[:-]?\s*\b(1[5-9]\d{2}|20\d{2})\b/,
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }
  return undefined;
}

export function extractPublisherFromText(text: string): string | undefined {
  if (!text) return undefined;

  const publishedBy = text.match(/(?:Published\s+by|Publisher\s*:)\s*([^\n\r.;]{2,80})/i);
  if (publishedBy?.[1]) {
    const candidate = cleanString(publishedBy[1]);
    if (candidate) return candidate;
  }

  const arPublisher = text.match(/(?:الناشر\s*[:-]\s*|(?:دار|مؤسسة|مكتبة)\s+[^\n\r،.]{2,60})/);
  if (arPublisher?.[0]) {
    const candidate = cleanString(arPublisher[0].replace(/^الناشر\s*[:-]\s*/, ''));
    if (candidate) return candidate;
  }

  const lower = text.toLowerCase();
  for (const publisher of KNOWN_PUBLISHERS) {
    if (lower.includes(publisher.toLowerCase())) {
      return publisher;
    }
  }

  return undefined;
}

export function extractAuthorFromText(text: string): string | undefined {
  if (!text) return undefined;

  const labeled = text.match(
    /(?:Authors?|Written[ \t]+by)[ \t]*[:-]?[ \t]*([A-Z][A-Za-z.'-]+(?:[ \t]+[A-Z][A-Za-z.'-]+){1,5})/,
  );
  if (labeled?.[1]) return cleanString(labeled[1]);

  const arLabeled = text.match(
    /(?:تأليف|المؤلف|بقلم)[ \t]*[:-]?[ \t]*([\u0600-\u06FF.]+(?:[ \t]+[\u0600-\u06FF.]+){0,5})/,
  );
  if (arLabeled?.[1]) return cleanString(arLabeled[1]);

  return undefined;
}

export function inferCategoryFromContent(text: string): BookCategoryPreset | undefined {
  if (!text) return undefined;
  const lower = text.toLowerCase();

  let bestCategory: BookCategoryPreset | undefined;
  let bestScore = 0;

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as [
    BookCategoryPreset,
    string[],
  ][]) {
    if (keywords.length === 0) continue;
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw.toLowerCase())) {
        score += kw.includes(' ') ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  return bestScore >= 2 ? bestCategory : undefined;
}

export function mergeExtractedMetadata(params: {
  info?: PdfInfoDictionary;
  xmp?: Record<string, string>;
  frontMatterText: string;
  pageCount?: number;
  fallbackFileName?: string;
}): ExtractedBookMetadata {
  const { info, xmp, frontMatterText, pageCount, fallbackFileName } = params;

  const title =
    cleanString(info?.Title) ??
    cleanString(xmp?.['dc:title']);

  const author =
    cleanString(info?.Author) ??
    cleanString(xmp?.['dc:creator']) ??
    extractAuthorFromText(frontMatterText);

  const description =
    cleanString(info?.Subject) ??
    cleanString(xmp?.['dc:description']);

  const tags =
    cleanString(info?.Keywords) ??
    cleanString(xmp?.['pdf:keywords']) ??
    cleanString(xmp?.['dc:subject']);

  const publishedDate =
    extractPublishedDateFromText(frontMatterText) ??
    parsePdfDate(xmp?.['dc:date']) ??
    parsePdfDate(info?.CreationDate);

  const publisher =
    cleanString(xmp?.['dc:publisher']) ??
    extractPublisherFromText(frontMatterText);

  const edition =
    cleanString(xmp?.['prism:edition']) ??
    extractEditionFromText(frontMatterText);

  const isbn =
    cleanString(xmp?.['prism:isbn']) ??
    extractIsbnFromText(frontMatterText);

  const language = detectBookLanguageFromText(
    `${title ?? ''} ${description ?? ''} ${frontMatterText}`,
  );

  const classificationCorpus = [
    title,
    description,
    tags,
    fallbackFileName?.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '),
    frontMatterText,
  ]
    .filter(Boolean)
    .join(' ');

  const category = inferCategoryFromContent(classificationCorpus);

  const result: ExtractedBookMetadata = {
    title,
    language,
    pageCount: typeof pageCount === 'number' && pageCount > 0 ? pageCount : undefined,
    category,
    author,
    publisher,
    publishedDate,
    edition,
    isbn,
    description,
    tags,
    extractedFieldCount: 0,
  };

  const trackedValues = [
    result.title,
    result.language,
    result.pageCount,
    result.category,
    result.author,
    result.publisher,
    result.publishedDate,
    result.edition,
    result.isbn,
    result.description,
    result.tags,
  ];
  result.extractedFieldCount = trackedValues.filter((v) => v !== undefined).length;

  return result;
}

export async function extractBookMetadataFromSource(
  source: File | string,
  fallbackFileName?: string,
): Promise<ExtractedBookMetadata> {
  const loadingTask =
    typeof source === 'string'
      ? pdfjsLib.getDocument({
          url: source,
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
        })
      : pdfjsLib.getDocument({
          data: new Uint8Array(await source.arrayBuffer()),
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
        });

  const pdf = await loadingTask.promise;
  try {
    const meta = await pdf.getMetadata().catch(() => null);
    const info = (meta?.info ?? undefined) as PdfInfoDictionary | undefined;
    const xmp: Record<string, string> = {};
    if (meta?.metadata) {
      const xmpKeys = [
        'dc:title',
        'dc:creator',
        'dc:description',
        'dc:subject',
        'dc:date',
        'dc:publisher',
        'pdf:keywords',
        'prism:edition',
        'prism:isbn',
      ];
      for (const key of xmpKeys) {
        const value: unknown = meta.metadata.get(key);
        if (typeof value === 'string') {
          xmp[key] = value;
        } else if (Array.isArray(value)) {
          xmp[key] = value.filter((item): item is string => typeof item === 'string').join(', ');
        }
      }
    }

    const pagesToScan = Math.min(pdf.numPages, MAX_FRONT_MATTER_PAGES);
    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pagesToScan; pageNum += 1) {
      try {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent({ disableNormalization: true });
        const rawItems: RawPdfTextItem[] = [];
        for (const item of content.items) {
          if (isRawTextItem(item)) {
            rawItems.push(item);
          }
        }
        const text = extractPlainPageText(
          rawItems,
          viewport.width,
          viewport.height,
          'en',
          viewport.transform,
        );
        if (text) {
          pageTexts.push(text);
        }
      } catch {
        // Ignore single-page extraction errors and continue with remaining pages
      }
    }

    const fileName = fallbackFileName ?? (typeof source === 'string' ? undefined : source.name);

    return mergeExtractedMetadata({
      info,
      xmp,
      frontMatterText: pageTexts.join('\n'),
      pageCount: pdf.numPages,
      fallbackFileName: fileName,
    });
  } finally {
    await loadingTask.destroy();
  }
}
