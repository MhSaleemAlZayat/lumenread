# Issue 01 — Arabic PDF Text Extraction Corruption Before TTS Synthesis

**Status:** Resolved (Pending PR Merge)  
**Severity:** High (Breaks Arabic read-along TTS quality and Arabic metadata extraction)  
**Affected Layers:** `Frontend` (`pdfTextMapper.ts`, `PdfPage.tsx`, `pdfMetadataExtractor.ts`, `PdfReader.tsx`), downstream impact on `Api` / `Infrastructure` (`SynthesizeSentenceHandler` → `PiperTtsEngine.SynthesizeAsync`)  
**GitHub Issue:** `#17`

---

## 1. Problem Statement

When reading Arabic PDF e-books in LumenRead, the text payload sent from the frontend to `POST /api/tts/synthesize` (and ultimately passed to `ITtsEngine.SynthesizeAsync` / `PiperTtsEngine.SynthesizeAsync`) is corrupted compared to the visual text displayed on the PDF page.

Instead of clean, connected Arabic words, Piper receives broken, letter-spaced, misordered, or split fragments—causing garbled, letter-by-letter, or mispronounced Arabic speech.

---

## 2. Where & When PDF Text Is Extracted (End-to-End Trace)

PDF text extraction happens **entirely on the frontend**—the backend never parses PDF text for TTS:

```text
PdfPage.tsx (IntersectionObserver -> page enters viewport)
  │
  ├─► page.render(...)                     # Renders PDF glyphs onto <canvas>
  ├─► page.getTextContent()                # pdfjs-dist returns RawPdfTextItem[]
  │
  ▼
pdfTextMapper.ts :: extractPageSentences()
  ├─► normalizeTextFragment(item.str)      # NFKC + strip zero-width chars
  ├─► Group items into visual lines (Y)
  ├─► Sort each line (RTL vs LTR)
  ├─► Join fragments into blockText        # <-- CORRUPTION HAPPENS HERE
  └─► Split into PageSentence[] + BoundingBox[]
  │
  ▼
AudioQueueController.ensureBuffered()      # src/frontend/src/services/audioQueue.ts
  └─► synthesizeSentence(sentence.text)    # POST /api/tts/synthesize
  │
  ▼
SynthesizeSentenceHandler.HandleAsync()    # src/backend/PdfTts.Application/...
  └─► PiperTtsEngine.SynthesizeAsync()     # Writes UTF-8 text to piper.exe stdin
```

A secondary extraction path also exists in `pdfMetadataExtractor.ts :: extractBookMetadataFromSource()` (on-demand front-matter scan for Feature 10), which joins `content.items` with `.join(' ')` and suffers from the same glyph-splitting issue on Arabic PDFs.

---

## 3. Root Cause Analysis (Verified Against `Hello_World_Channel_Evaluation_AR.pdf`)

Inspecting `page.getTextContent()` on the repository's sample Arabic PDF (`Hello_World_Channel_Evaluation_AR.pdf`, page 1, `y ≈ 759`) reveals the exact raw items returned by `pdfjs-dist`:

```json
[
  { "str": "ﺷ", "dir": "rtl", "x": 483, "w": 14 },
  { "str": "ﺎ", "dir": "rtl", "x": 479, "w": 4  },
  { "str": "ﻣ", "dir": "rtl", "x": 469, "w": 10 },
  { "str": "ﻞ", "dir": "rtl", "x": 458, "w": 11 },
  { "str": " ", "dir": "ltr", "x": 454, "w": 6  },
  { "str": "و", "dir": "rtl", "x": 446, "w": 8  },
  { "str": "ﺧ", "dir": "rtl", "x": 436, "w": 10 },
  { "str": "ﻄ", "dir": "rtl", "x": 422, "w": 14 },
  { "str": "ﺔ", "dir": "rtl", "x": 414, "w": 8  },
  { "str": " ", "dir": "ltr", "x": 409, "w": 6  },
  { "str": "ﻗ", "dir": "rtl", "x": 373, "w": 8  },
  { "str": "ﻨ", "dir": "rtl", "x": 368, "w": 6  },
  { "str": "ﺎ", "dir": "rtl", "x": 364, "w": 4  },
  { "str": "ة و", "dir": "rtl", "x": 342, "w": 21 },
  { "str": "ﺻ", "dir": "rtl", "x": 326, "w": 17 },
  { "str": "ﻔ", "dir": "rtl", "x": 318, "w": 8  },
  { "str": "ﺤ", "dir": "rtl", "x": 308, "w": 10 },
  { "str": "ﺔ", "dir": "rtl", "x": 300, "w": 8  },
  { "str": " ", "dir": "ltr", "x": 295, "w": 6  },
  { "str": "Hello World", "dir": "ltr", "x": 202, "w": 93 }
]
```

This exposes **five distinct causes** of Arabic text corruption:

### Cause 1 — Unconditional Space Insertion Between Every `TextItem` (Primary Bug)
In `src/frontend/src/services/pdfTextMapper.ts`:
- Line 97 drops all whitespace items (`if (!text.trim()) return null`), discarding explicit word-boundary markers.
- Lines 213–220 unconditionally insert `' '` between **every** pair of fragments (`blockText += ' '`).

Because Arabic PDFs (exported from Word, InDesign, Chrome, LibreOffice, LaTeX, etc.) emit shaped Arabic letters (Presentation Forms B, `U+FE70–U+FEFF`) as **separate 1-character `TextItem`s with `0px` horizontal gap** (`483 - (479 + 4) = 0`), every Arabic word is shattered into space-separated letters:

- **Expected PDF text:** `تقييم شامل وخطة نمو قناة وصفحة Hello World`
- **Actual extracted text sent to `SynthesizeAsync`:**
  `ت ق ي ي م ش ا م ل و خ ط ة ن م و ق ن ا ة و ص ف ح ة Hello World`

### Cause 2 — `NFKC` Splits Words on Arabic Presentation-Form Diacritics (`U+FE70–U+FE7F`)
In `normalizeTextFragment`:
```ts
raw.normalize('NFKC')
```
Unicode defines isolated Presentation-Form Arabic diacritics (e.g., `U+FE70` `ﹰ`, `U+FE72` `ﹲ`, `U+FE74` `ﹴ`, `U+FE76` `ﹶ`, `U+FE78` `ﹸ`, `U+FE7A` `ﹺ`, `U+FE7C` `ﹼ`, `U+FE7E` `ﹾ`) with compatibility decompositions starting with a **literal ASCII space** (`" " + "\u064E"`). Running `.normalize('NFKC')` directly injects spurious spaces inside Arabic words whenever a PDF encodes harakat using presentation forms.

Additionally, tatweel/kashida elongation characters (`\u0640`, `ـ`) left in extracted text can degrade Piper phoneme quality when words are stretched visually in justified Arabic layouts.

### Cause 3 — RTL Line Ordering by Left Edge (`x`) & Reversed Embedded LTR Runs
In `pdfTextMapper.ts` line 172:
```ts
const ordered = [...line.items].sort((a, b) =>
  lineLang === 'ar' ? b.box.x - a.box.x : a.box.x - b.box.x,
);
```
Two defects occur here:
1. **Left-edge vs right-edge sorting:** On RTL lines, characters flow right-to-left, so items should be ordered by **right edge (`x + width`) descending** (breaking ties by `x` descending). Wide or slightly overlapping glyphs can swap order when sorted only by left edge `x`.
2. **Embedded LTR runs reversed:** On an Arabic line containing multiple LTR items (e.g., `"YouTube:"` at `x=200` and `"Hello World"` at `x=250`, or split multi-word English phrases / numbers), pure right-to-left sorting reverses the LTR tokens into `"World Hello YouTube:"`.

### Cause 4 — Visually Reversed Multi-Character RTL `TextItem`s (Legacy PDF Generators)
Some Arabic PDF generators store multi-character Arabic strings inside a single `TextItem` in **visual LTR order** (e.g., `"ﺔﺤﻔﺻ"` instead of `"ﺻﻔﺤﺔ"`). When `NFKC` is applied without checking presentation-form directionality, the word becomes backwards (`"ةحفص"`).

We can detect visual-order Arabic presentation runs reliably before `NFKC` because:
- In logical order, **initial forms** appear at the start of a word and **final forms** appear at the end.
- In visual (reversed) order, **final forms** appear before **initial/medial forms** (e.g., final `ﺔ` at index 0, initial `ﺻ` at the last index).

### Cause 5 — `pdf.js` Worker Pre-BiDi Normalization Reversing Arabic Presentation Forms-A Ligatures (Major Adobe/Word Arabic PDF Bug)
In Arabic PDFs created by Adobe InDesign / Acrobat / Microsoft Word using traditional Arabic fonts (verified on `b104142b7a8c480cabb3adb2e8b6810e.pdf`), common 2- and 3-letter Arabic ligatures are encoded as single **Arabic Presentation Forms-A** codepoints (`U+FB50–U+FDFF`, e.g. `ﰲ` = `في`, `ﳌ` = `لم`, `ﱪ` = `بر`, `ﱰ` = `تر`, `ﲑ` = `ير`, `ﳍ` = `له`, `ﳝ` = `يم`, `ﳉ` = `لج`, `ﲦ` = `لمح`, `ﲔ` = `ين`, `ﱴ` = `تي`).

Inside `pdfjs-dist`'s worker (`runBidiTransform`), **`normalizeUnicode(text)` runs BEFORE `bidi(text)`** whenever `disableNormalization` is `false` (the default):
1. `normalizeUnicode` expands the atomic ligature `ﳌ` → `"لم"` inside the visual-LTR string.
2. `bidi` then reverses the RTL string character-by-character, flipping `"لم"` → **`"مل"`**, `"في"` → **`"يف"`**, `"بر"` → **`"رب"`**, `"تر"` → **`"رت"`**, `"ير"` → **`"ري"`**, `"له"` → **`"هل"`**, `"لج"` → **`"جل"`**, etc.
3. Result: `"المفاوضات التي دارت بين إسرائيل وسورية عبر الوساطة التركية، في النصف الأول..."` becomes `"املفاوضات اليت دارت بني إسرائيل وسورية عرب الوساطة الرتكية، يف النصف الأول..."`.

**Fix:** Call `page.getTextContent({ disableNormalization: true })` in both `PdfPage.tsx` and `pdfMetadataExtractor.ts` so `pdf.js`'s `bidi()` moves each ligature codepoint atomically, and then expand ligatures with `NFKC` **after** `bidi()` in `normalizePdfTextFragment()`. Additionally, repair 2-glyph reversed leading `[final, initial]` Presentation-Form-B pairs (such as `ﺎﺛ` in `ﻹﺎﺛرة` → `لإثارة` and `ﺎﺑ` in `ﺎﺑﳌﻘﺎﺑﻞ` → `بالمقابل`) while preserving valid logical boundaries (`ﻘﺎﺑﻞ` → `قابل`), and separate short paragraph-ending lines so trailing superscript footnote numbers (`طبرية". 24`) do not bleed onto the next paragraph.

### Cause 6 — `U+FFFD` (Replacement Character) Destabilizing Piper's Arabic VITS Vocoder Into Noise
In PDFs where a subset font's `ToUnicode` CMap literally maps a few custom ligatures to `<FFFD>` (verified in `b104142b7a8c480cabb3adb2e8b6810e.pdf` CMaps #6/#7, producing `وفذة` on PDF page 27 / printed page 26), passing even **one** `U+FFFD` (``) into `piper.exe` (`espeak-ng` + `ar_JO-clartts-medium.onnx`) destabilizes the VITS neural vocoder into 14+ seconds of unintelligible screeching noise.

**Fix (Defense-in-Depth):** Strip `U+FFFD`, Private Use Area (`U+E000–U+F8FF`), Unicode non-characters, zero-width/BiDi controls, and C0/C1 control characters in both `arabicTextNormalizer.ts` (`normalizePdfTextFragment`) on the frontend and `PiperTtsEngine.SanitizeTextForSynthesis` on the backend before piping text to `piper.exe`.

### Cause 7 — Missing / Broken `ToUnicode` CMap or Scanned Image PDFs (PDF-Level Limitation)
Some legacy Arabic PDFs render visually via embedded glyph outlines (`<canvas>` looks normal), yet their embedded fonts omit or corrupt the `ToUnicode` CMap—causing `page.getTextContent()` to output replacement characters (`\uFFFD`), Private Use Area codepoints (`U+E000–U+F8FF`), or Latin-1 mojibake (`¡¢£¤¥`).

String normalization cannot reconstruct missing Unicode mappings. However, the app **should detect** corrupted text layers (high ratio of PUA/`\uFFFD`/non-Arabic garbled characters on an Arabic book) and surface a clear, actionable UI warning (with optional local OCR planned as a future enhancement).

---

## 4. Detailed Fix Plan

### Step 1 — Arabic Normalization & Visual-Order Repair (`pdfTextMapper.ts`)
Create a dedicated, well-tested Arabic text normalization pipeline in `pdfTextMapper.ts` (or a sibling helper `src/frontend/src/services/arabicTextNormalizer.ts` imported by both `pdfTextMapper.ts` and `pdfMetadataExtractor.ts`):

1. **Detect & repair visually reversed single-item Arabic runs (before `NFKC`):**
   - Inspect raw `TextItem.str` for Arabic Presentation Forms (`U+FB50–U+FDFF`, `U+FE70–U+FEFF`).
   - Score directional cues: if characters in a contiguous Arabic presentation run have final-form glyphs preceding medial/initial-form glyphs (e.g., `final -> medial -> initial`), reverse that run before normalization.
   - Be careful NOT to reverse items that `pdfjs-dist` already returned in logical order (like `"ة و"`, `"ات والإ"`, `"ر، و"` in `Hello_World_Channel_Evaluation_AR.pdf` where standard `U+0600–U+06FF` characters are already logical!).
2. **Map Presentation-Form diacritics (`U+FE70–U+FE7F`) directly to combining diacritics BEFORE `NFKC`:**
   - Map `ﹰ/ﹱ → \u064B`, `ﹲ → \u064C`, `ﹴ → \u064D`, `ﹶ/ﹷ → \u064E`, `ﹸ/ﹹ → \u064F`, `ﹺ/ﹻ → \u0650`, `ﹼ/ﹽ → \u0651`, `ﹾ/ﹿ → \u0652`.
   - Then run `.normalize('NFKC')` to convert shaped letter forms (`U+FE80–U+FEFC`) and ligatures (`لا` `U+FEFB`/`U+FEFC`, `الله` `U+FDF2`) to standard Arabic letters (`U+0621–U+064A`).
   - Strip stray spaces immediately before combining diacritics (`\s+([\u064B-\u065F\u0670])` → `$1`).
   - Strip tatweel (`\u0640`) and zero-width/BiDi control chars (`\u200B-\u200F`, `\u202A-\u202E`, `\u2066-\u2069`, `\uFEFF`).

### Step 2 — Gap-Aware Word Joining & Preserved Whitespace (`pdfTextMapper.ts`)
Replace unconditional space insertion with geometry-aware word-boundary detection:

1. **Retain per-item metrics on normalized fragments:**
   - Track raw leading/trailing whitespace flags (`hasLeadingSpace`, `hasTrailingSpace`) before trimming, plus `fontHeight` in normalized page units (`fontHeightPx / pageWidth` or unscaled px coordinates) and raw item `dir` (`'rtl' | 'ltr' | 'ttb'`).
   - Do not discard pure whitespace items until after line sorting—or use them as explicit `spaceSeparator` hints between neighboring non-empty items on the same line!
2. **RTL-accurate line sorting + BiDi run preservation:**
   - For RTL lines (`lineLang === 'ar'`):
     - Sort items by **right edge (`box.x + box.width`) descending**, tie-breaking by `box.x` descending.
     - Group contiguous strictly-LTR runs (Latin words / numbers / URLs with `itemLang === 'en'` or `dir === 'ltr'` containing Latin/digits, separated only by LTR punctuation/spaces) and reverse each contiguous LTR run back to **left-to-right** order while keeping the run at its RTL slot on the line!
   - For LTR lines (`lineLang === 'en'`):
     - Sort items by **left edge (`box.x`) ascending**.
     - Group contiguous strictly-Arabic runs and order them right-to-left within their LTR slot.
3. **Geometry-based space decision between `prevFrag` and `frag` on the SAME visual line:**
   - Compute horizontal gap in normalized X coordinates:
     - For RTL progression: `gap = prevFrag.box.x - (frag.box.x + frag.box.width)`
     - For LTR progression: `gap = frag.box.x - (prevFrag.box.x + prevFrag.box.width)`
     - (When inside a contiguous LTR run on an RTL line, use LTR progression `frag.box.x - (prevFrag.box.x + prevFrag.box.width)`!)
   - Compute an adaptive space threshold based on font size:
     - `const avgCharHeight = Math.min(prevFrag.fontHeightNormX, frag.fontHeightNormX)`
     - `const spaceThreshold = avgCharHeight * 0.16` (tunable and verified against both English & Arabic PDFs).
   - Insert `' '` **if and only if** at least one of the following holds:
     1. A line break occurred (unless it's an English hyphen break), OR
     2. An explicit whitespace `TextItem` sat between `prevFrag` and `frag`, OR
     3. `prevFrag.hasTrailingSpace || frag.hasLeadingSpace`, OR
     4. `gap > spaceThreshold`, OR
     5. Script transition between Arabic and Latin/digits (e.g., `صفحة` followed directly by `Hello` or `2026` with `gap >= 0`).
   - Otherwise, concatenate **directly without inserting a space** (`blockText += trimmed`)!
4. **Preserve accurate highlight `BoundingBox` mapping:**
   - Because `charMap` maps every character in `blockText` to its `charBox` and `mergeBoxesByLine` computes the union bounding box per visual line, removing spurious spaces between adjacent Arabic letters keeps highlight rectangles **tight and exact** with zero misalignment.

### Step 3 — Reuse Clean Reconstruction in `pdfMetadataExtractor.ts`
Update `extractBookMetadataFromSource()` in [pdfMetadataExtractor.ts](file:///d:/Dev/Projects/Personal/PDF%20TTS/src/frontend/src/services/pdfMetadataExtractor.ts) to build front-matter page text using the same gap-aware line reconstruction (via `extractPageSentences` or a shared `extractPlainPageText` helper) instead of `.join(' ')`. This ensures Arabic author (`تأليف`), publisher (`دار ...`), edition (`الطبعة`), date, and category keyword matching work accurately on glyph-split Arabic PDFs too.

### Step 4 — Corrupted Text-Layer / Missing `ToUnicode` CMap Detection (UX Safeguard)
Add a lightweight quality check helper (`assessExtractedTextQuality(sentences, bookLanguage)`):
- Inspects extracted page text for high ratios of Unicode Replacement Characters (`\uFFFD`), Private Use Area glyphs (`U+E000–U+F8FF`), or (for Arabic books) predominantly garbled Latin/control symbols with almost zero Arabic Unicode letters.
- When detected on a page, display a non-intrusive bilingual banner in `PdfReader.tsx` informing the user that this PDF's embedded font lacks a standard Unicode text map (common in older Arabic DTP/scanned PDFs) so text-to-speech may require an OCR-processed copy.

---

## 5. Verification & Test Plan

1. **Unit Tests (`pdfTextMapper.test.ts`):**
   - Glyph-per-item Arabic word reconstruction (using exact coordinate patterns from `Hello_World_Channel_Evaluation_AR.pdf` → verifies `"تقييم شامل وخطة نمو قناة وصفحة Hello World"` with zero broken-letter spaces).
   - Mixed Arabic + multi-word English (`"تقييم قناة Hello World اليوم"`) → verifies English words stay in LTR order (`Hello World`, not `World Hello`).
   - Presentation-form diacritics (`U+FE76`, `U+FE7C`, etc.) + tatweel (`ـ`) → verifies no bogus spaces injected inside words and diacritics preserved cleanly.
   - Visually reversed single-item Arabic presentation-form run (`"ﺔﺤﻔﺻ"`) → verifies logical restoration (`"صفحة"`), while already-logical mixed items (`"ة و"`, `"ات والإ"`) remain untouched.
   - Integration-style Vitest test reading the actual `Hello_World_Channel_Evaluation_AR.pdf` via `pdfjs-dist/legacy` (if fast and deterministic) or fixture snapshot to lock in zero regressions.
   - Regression checks ensuring all 8 existing `pdfTextMapper.test.ts` tests (English hyphenation, abbreviations, CropBox offsets, non-overlapping sentence boxes) continue passing.
2. **Metadata Extractor Tests (`pdfMetadataExtractor.test.ts`):**
   - Verify glyph-split Arabic front matter still extracts `author`, `publisher`, `publishedDate`, `edition`, and `category`.
3. **Full Suite & Manual Verification:**
   - `npm test`, `npm run lint`, `npm run build` in `src/frontend`.
   - `dotnet test PdfTts.slnx`.
   - Manual playback test in the browser with `Hello_World_Channel_Evaluation_AR.pdf` inspecting the exact JSON `text` sent to `POST /api/tts/synthesize` and confirming clean Arabic pronunciation from Piper.

---

## 6. Acceptance Criteria
- [ ] Glyph-split Arabic PDFs (like `Hello_World_Channel_Evaluation_AR.pdf`) extract connected Arabic words without spaces inserted between individual letters.
- [ ] Arabic Presentation-Form diacritics (`U+FE70–U+FE7F`) normalize cleanly without splitting words.
- [ ] Mixed Arabic + English lines preserve logical reading order for both Arabic words and embedded multi-word English/numeric spans.
- [ ] Visually reversed Presentation-Form Arabic `TextItem`s are detected and restored without breaking already-logical items.
- [ ] Highlight bounding boxes on Arabic pages remain tightly aligned with the active sentence.
- [ ] `pdfMetadataExtractor.ts` uses clean gap-aware Arabic text reconstruction for front-matter scanning.
- [ ] PDFs with broken/missing `ToUnicode` CMaps surface a clear bilingual warning in the reader instead of silently sending gibberish to TTS.
- [ ] All frontend (`npm test`, `npm run lint`, `npm run build`) and backend (`dotnet test`) checks pass.
