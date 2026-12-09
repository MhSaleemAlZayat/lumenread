# Feature 02 — PDF Reader & Read-Along Highlighting (LTR + RTL)

**Phase:** 1 (MVP)  
**Primary Layers:** `Frontend` (`pdfjs-dist`, `pdfTextMapper`, `PdfReader`, `PdfPage`)

---

## 1. Goal
Render PDF e-books smoothly in the browser while mapping every extracted sentence to its exact visual bounding boxes—enabling synchronized highlighting, auto-scrolling, and click-anywhere-to-read for both English and Arabic PDFs.

## 2. Functional Requirements
- **Virtualized Page Rendering:** Render only visible pages plus a 1–2 page buffer using `pdfjs-dist` `<canvas>` so 500+ page books remain smooth.
- **Zoom & Navigation:** Support zoom in/out, fit-to-width, and jump-to-page input.
- **Sentence Extraction & Bounding Box Mapping (`pdfTextMapper.ts`):**
  - Convert `PDF.js` text items (`str`, `transform`, `width`, `height`) into ordered sentences.
  - Attach an array of normalized bounding boxes (`{ x, y, width, height }`) to each sentence so multi-line sentences highlight accurately across line breaks.
- **Read-Along Highlighting:**
  - Render a transparent overlay layer above each PDF `<canvas>`.
  - Highlight the active sentence smoothly and auto-scroll the viewport to keep it comfortably centered (only when user isn't manually scrolling away).
- **Click-Anywhere-to-Read:** Clicking any sentence on any page immediately sets the active sentence and starts/jumps playback there.

## 3. Bilingual (Arabic & English) Considerations
- **English (LTR):**
  - Rejoin hyphenated end-of-line words (`develop-\nment` → `development`).
  - Avoid false sentence splits on common abbreviations (`Dr.`, `Mr.`, `Mrs.`, `e.g.`, `i.e.`, decimals like `3.14`).
- **Arabic (RTL):**
  - Sort text items per line right-to-left when logical order is reversed by PDF generators.
  - Normalize Unicode presentation forms (`NFKC`) and strip stray zero-width characters while keeping Arabic diacritics (Tashkeel) intact for pronunciation.
  - Split on Arabic sentence delimiters (`؟`, `؛`, `.`, `!`) and split overly long sentences (>250 chars) safely on commas (`،`, `,`) or spaces.

## 4. Recommended PR Slices
1. `feat/reader-pdf-viewer`: Virtualized `PdfReader` + `PdfPage` canvas rendering + zoom/page controls.
2. `feat/reader-text-mapper`: `pdfTextMapper.ts` for English LTR & Arabic RTL sentence extraction + unit tests.
3. `feat/reader-highlight-overlay`: Clickable bounding-box highlight overlay + auto-scroll behavior.

## 5. Acceptance Criteria
- [ ] Large PDFs (300+ pages) scroll smoothly without memory spikes.
- [ ] Multi-line sentences highlight accurately on both English and Arabic PDFs.
- [ ] Clicking any sentence selects it and emits the sentence jump event to the playback store.
- [ ] Unit tests verify English hyphen merging and Arabic RTL sentence splitting.
