# Feature 06 — Smart Header, Footer & Page-Number Skipping

**Phase:** 2 (Focus Enhancements)  
**Primary Layers:** `Frontend` (`pdfTextMapper.ts`)

---

## 1. Goal
Prevent the TTS voice from breaking the reader's flow by automatically detecting and skipping repetitive headers, footers, and standalone page numbers while keeping them visible on the PDF page.

## 2. Functional Requirements
- **Margin Band Detection:** Inspect text items positioned in the top ~8% and bottom ~8% of each page's vertical height.
- **Repetition & Pattern Heuristics:**
  - Mark standalone numbers in top/bottom margins (both Western `1, 2, 142` and Arabic-Indic numerals `١، ٢، ١٤٢`) as non-spoken.
  - Detect repeating running headers/footers (e.g., book title or chapter name appearing at the same Y-band across 3+ consecutive pages) and mark them as skipped.
- **User Control:**
  - Toggle `"Skip headers & page numbers"` in reader settings (enabled by default).
  - Skipped items remain visible on the PDF page (and optionally show a subtle muted indicator if hovered) and can still be clicked manually if the user wants them read.

## 3. Bilingual (Arabic & English) Considerations
- Recognize both Western digits (`0-9`) and Eastern Arabic-Indic digits (`٠-٩`) in page number patterns (e.g., `Page 12`, `ص ١٢`, `- 12 -`).

## 4. Recommended PR Slices
1. `feat/pdf-smart-skip-headers`: Margin-band & repetition detector in `pdfTextMapper.ts` + unit tests for English and Arabic page numbers/headers + settings toggle.

## 5. Acceptance Criteria
- [ ] Repeating headers/footers and Western/Arabic page numbers are skipped automatically during continuous playback.
- [ ] Disabling the setting restores reading of all page text immediately.
- [ ] Unit tests cover English and Arabic-Indic page numbers and multi-page repeating headers.
