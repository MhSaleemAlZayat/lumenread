export interface BoundingBox {
  /** Normalized 0..1 coordinates relative to page width/height */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageSentence {
  id: string;
  pageNumber: number;
  sentenceIndex: number;
  text: string;
  language: 'en' | 'ar';
  boxes: BoundingBox[];
}

export interface RawPdfTextItem {
  str: string;
  /** PDF transform matrix [a, b, c, d, tx, ty] */
  transform: number[];
  width: number;
  height: number;
  /** Optional text direction hint from PDF.js ('ltr' | 'rtl' | 'ttb') */
  dir?: string;
}
