const PRESENTATION_DIACRITICS_MAP: Record<string, string> = {
  '\uFE70': '\u064B', // Fathatan isolated
  '\uFE71': '\u064B', // Fathatan medial
  '\uFE72': '\u064C', // Dammatan isolated
  '\uFE74': '\u064D', // Kasratan isolated
  '\uFE76': '\u064E', // Fatha isolated
  '\uFE77': '\u064E', // Fatha medial
  '\uFE78': '\u064F', // Damma isolated
  '\uFE79': '\u064F', // Damma medial
  '\uFE7A': '\u0650', // Kasra isolated
  '\uFE7B': '\u0650', // Kasra medial
  '\uFE7C': '\u0651', // Shadda isolated
  '\uFE7D': '\u0651', // Shadda medial
  '\uFE7E': '\u0652', // Sukun isolated
  '\uFE7F': '\u0652', // Sukun medial
};

const PRESENTATION_INITIAL_FORMS = new Set<number>([
  0xfe8b, 0xfe91, 0xfe97, 0xfe9b, 0xfe9f, 0xfea3, 0xfea7, 0xfeb3, 0xfeb7, 0xfebb,
  0xfebf, 0xfec3, 0xfec7, 0xfecb, 0xfecf, 0xfed3, 0xfed7, 0xfedb, 0xfedf, 0xfee3,
  0xfee7, 0xfeeb, 0xfef3,
]);

const PRESENTATION_MEDIAL_FORMS = new Set<number>([
  0xfe8c, 0xfe92, 0xfe98, 0xfe9c, 0xfea0, 0xfea4, 0xfea8, 0xfeb4, 0xfeb8, 0xfebc,
  0xfec0, 0xfec4, 0xfec8, 0xfecc, 0xfed0, 0xfed4, 0xfed8, 0xfedc, 0xfee0, 0xfee4,
  0xfee8, 0xfeec, 0xfef4,
]);

const PRESENTATION_FINAL_FORMS = new Set<number>([
  0xfe82, 0xfe84, 0xfe86, 0xfe88, 0xfe8a, 0xfe8e, 0xfe90, 0xfe94, 0xfe96, 0xfe9a,
  0xfe9e, 0xfea2, 0xfea6, 0xfeaa, 0xfeac, 0xfeae, 0xfeb0, 0xfeb2, 0xfeb6, 0xfeba,
  0xfebe, 0xfec2, 0xfec6, 0xfeca, 0xfece, 0xfed2, 0xfed6, 0xfeda, 0xfede, 0xfee2,
  0xfee6, 0xfeea, 0xfeee, 0xfef0, 0xfef2,
]);

const ZERO_WIDTH_AND_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// Only single-letter Presentation Forms-B positional glyphs (excludes Lam-Alef ligatures U+FEF5-U+FEFC
// and Presentation Forms-A ligatures U+FB50-U+FDFF, which are atomic logical ligatures).
const POSITIONAL_FORM_RUN_REGEX = /[\uFE81-\uFEF4]+/g;

function stripInvalidTtsChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const isReplacementOrPua =
      code === 0xfffd ||
      (code >= 0xe000 && code <= 0xf8ff) ||
      (code >= 0xfdd0 && code <= 0xfdef) ||
      code >= 0xfffe;
    const isNonWhitespaceControl =
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      (code >= 0x7f && code <= 0x9f);
    if (!isReplacementOrPua && !isNonWhitespaceControl) {
      out += text[i];
    }
  }
  return out;
}
const PRESENTATION_DIACRITIC_REGEX = /[\uFE70-\uFE72\uFE74\uFE76-\uFE7F]/g;

type PresentationFormKind = 'initial' | 'medial' | 'final' | 'other';

function classifyPresentationForm(codePoint: number): PresentationFormKind {
  if (PRESENTATION_INITIAL_FORMS.has(codePoint)) return 'initial';
  if (PRESENTATION_MEDIAL_FORMS.has(codePoint)) return 'medial';
  if (PRESENTATION_FINAL_FORMS.has(codePoint)) return 'final';
  return 'other';
}

// Presentation Forms-A ligatures that have a left-joining tail (initial/medial ligatures U+FC97-U+FD3D)
function isLeftJoiningBeforeRun(raw: string, runOffset: number): boolean {
  if (runOffset <= 0) return false;
  const prevCode = raw.codePointAt(runOffset - 1) ?? 0;
  return prevCode >= 0xfc97 && prevCode <= 0xfd3d;
}

/**
 * Detects and repairs contiguous Arabic Presentation-Form-B positional runs that
 * were stored in visual (left-to-right) order instead of logical reading order:
 * - Full reversed words like `ﺔﺤﻔﺻ` (`[final, medial, medial, initial]` -> `ﺻﻔﺤﺔ`)
 * - Reversed 2-glyph pairs like `ﺎﺛ` in `ﻹﺎﺛرة` / `واﺎﺛﺌﻖ` or `ﺎﺑ` in `ﺎﺑﳌﻘﺎﺑﻞ` / `ﺎﺑﻠﻐﺔ`
 *   where a `final` form appears at the start of a positional run before an `initial` form
 *   without any left-joining glyph preceding it.
 * Never reverses valid logical runs like `ﻘﺎﺑﻞ` (`[medial, final, initial, final]`)
 * and never crosses atomic ligatures (U+FB50-U+FDFF, U+FEF5-U+FEFC) or standard U+06xx text.
 */
export function repairVisualArabicOrder(raw: string): string {
  if (!POSITIONAL_FORM_RUN_REGEX.test(raw)) {
    return raw;
  }

  return raw.replace(POSITIONAL_FORM_RUN_REGEX, (run, offset: number) => {
    const chars = Array.from(run);
    if (chars.length < 2) return run;

    const kinds = chars.map((ch) => classifyPresentationForm(ch.codePointAt(0) ?? 0));

    let logicalHits = 0;
    let visualHits = 0;

    for (let i = 0; i < kinds.length - 1; i++) {
      const a = kinds[i];
      const b = kinds[i + 1];

      // Logical order: initial -> medial/final, or medial -> final
      if (
        (a === 'initial' && (b === 'medial' || b === 'final')) ||
        (a === 'medial' && b === 'final')
      ) {
        logicalHits++;
      }

      // Visual (reversed) order:
      // - medial -> initial is always reversed
      // - final -> medial is always reversed
      // - final -> initial is reversed ONLY if the final form is NOT validly joined from a
      //   preceding initial/medial (otherwise `ﻘﺎﺑﻞ` would look like final -> initial!)
      if ((a === 'medial' && b === 'initial') || (a === 'final' && b === 'medial')) {
        visualHits++;
      } else if (a === 'final' && b === 'initial') {
        const prevKind = i > 0 ? kinds[i - 1] : 'other';
        const nextKind = i + 2 < kinds.length ? kinds[i + 2] : 'other';
        const validLogicalBoundary =
          (prevKind === 'initial' || prevKind === 'medial') &&
          (nextKind === 'medial' || nextKind === 'final');
        if (!validLogicalBoundary) {
          visualHits++;
        }
      }
    }

    if (visualHits > logicalHits) {
      return chars.reverse().join('');
    }

    // Handle a reversed 2-glyph ligature pair at the start of an otherwise logical run
    // (e.g. `ﺎﺛﺌﻖ` -> `ﺛﺎﺌﻖ` = وثائق, `ﺎﺑﻠﻐﺔ` -> `ﺑﺎﻠﻐﺔ` = باللغة):
    // a `final` form cannot validly begin a positional run unless preceded by a left-joining ligature.
    if (
      kinds[0] === 'final' &&
      kinds[1] === 'initial' &&
      !isLeftJoiningBeforeRun(raw, offset)
    ) {
      [chars[0], chars[1]] = [chars[1], chars[0]];
      return chars.join('');
    }

    return run;
  });
}

/**
 * Normalizes a raw PDF text fragment for clean English & Arabic reading:
 * - Repairs visually reversed Presentation-Form-B positional runs before NFKC.
 * - Maps Presentation-Form diacritics (U+FE70-U+FE7F) directly to combining marks so
 *   NFKC never injects bogus spaces inside Arabic words.
 * - Expands Presentation Forms-A/B ligatures (e.g. ﰲ، ﳌ، ﱪ، ﱰ) via NFKC AFTER pdf.js BiDi.
 * - Strips zero-width/BiDi control characters and tatweel elongation (\u0640).
 * - Removes any space NFKC inserts before combining Arabic diacritics (e.g. U+FC5E-U+FC63).
 */
export function normalizePdfTextFragment(raw: string): string {
  if (!raw) return '';

  const repaired = repairVisualArabicOrder(raw);
  const mappedDiacritics = repaired.replace(
    PRESENTATION_DIACRITIC_REGEX,
    (ch) => PRESENTATION_DIACRITICS_MAP[ch] ?? ch,
  );

  return stripInvalidTtsChars(
    mappedDiacritics
      .normalize('NFKC')
      .replace(ZERO_WIDTH_AND_BIDI_REGEX, '')
      .replace(/\u0640+/g, '')
      .replace(/\s+([\u064B-\u065F\u0670])/g, '$1')
      .replace(/[ \t\r\n]+/g, ' '),
  );
}

export interface TextQualityAssessment {
  isLikelyCorrupted: boolean;
  reason?: 'pua_or_replacement' | 'arabic_mojibake';
}

/**
 * Detects PDF pages whose embedded fonts lack a valid ToUnicode CMap (e.g. emitting
 * replacement characters, Private Use Area glyphs, or Latin-1 mojibake on Arabic books).
 */
export function assessExtractedTextQuality(
  texts: readonly string[],
  expectedLanguage: 'en' | 'ar',
): TextQualityAssessment {
  const combined = texts.join(' ').replace(/\s+/g, '');
  const total = combined.length;
  if (total < 25) {
    return { isLikelyCorrupted: false };
  }

  let puaOrReplacement = 0;
  let arabicCount = 0;
  let mojibakeCount = 0;

  for (const ch of combined) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0xfffd || (code >= 0xe000 && code <= 0xf8ff)) {
      puaOrReplacement++;
    } else if (code >= 0x0600 && code <= 0x06ff) {
      arabicCount++;
    } else if (code >= 0x0080 && code <= 0x024f) {
      mojibakeCount++;
    }
  }

  if (puaOrReplacement / total >= 0.15) {
    return { isLikelyCorrupted: true, reason: 'pua_or_replacement' };
  }

  if (expectedLanguage === 'ar' && arabicCount === 0 && mojibakeCount / total >= 0.2) {
    return { isLikelyCorrupted: true, reason: 'arabic_mojibake' };
  }

  return { isLikelyCorrupted: false };
}
