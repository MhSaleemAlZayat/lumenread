import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { extractPageSentences } from '../../services/pdfTextMapper';
import type { ThemeMode } from '../../types/progress';
import type { PageSentence, RawPdfTextItem } from '../../types/reader';

export type FocusDimIntensity = 'low' | 'medium' | 'high';

const DIM_OPACITY: Record<FocusDimIntensity, number> = {
  low: 0.35,
  medium: 0.55,
  high: 0.75,
};

const CANVAS_THEME_FILTER: Record<ThemeMode, string> = {
  0: 'none',
  1: 'sepia(25%) brightness(96%) contrast(95%)',
  2: 'invert(88%) hue-rotate(180deg)',
};

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  defaultWidth: number;
  defaultHeight: number;
  defaultLanguage: 'en' | 'ar';
  activeSentenceId: string | null;
  focusMode: boolean;
  focusDimIntensity: FocusDimIntensity;
  themeMode: ThemeMode;
  skippedSentenceIds?: Set<string>;
  highlightedSentenceIds?: Set<string>;
  onSentencesExtracted?: (pageNumber: number, sentences: PageSentence[]) => void;
  onSelectSentence?: (sentence: PageSentence) => void;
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

export function PdfPage({
  pdf,
  pageNumber,
  scale,
  defaultWidth,
  defaultHeight,
  defaultLanguage,
  activeSentenceId,
  focusMode,
  focusDimIntensity,
  themeMode,
  skippedSentenceIds,
  highlightedSentenceIds,
  onSentencesExtracted,
  onSelectSentence,
}: PdfPageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const extractedRef = useRef(false);
  const lastScrolledActiveIdRef = useRef<string | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);
  const [sentences, setSentences] = useState<PageSentence[]>([]);
  const [hoveredSentenceId, setHoveredSentenceId] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState({
    width: defaultWidth * scale,
    height: defaultHeight * scale,
  });

  useEffect(() => {
    extractedRef.current = false;
    setSentences([]);
  }, [pdf, pageNumber, defaultLanguage]);

  useEffect(() => {
    setDimensions({ width: defaultWidth * scale, height: defaultHeight * scale });
  }, [defaultWidth, defaultHeight, scale]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const renderObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setShouldRender(entry.isIntersecting);
        }
      },
      { rootMargin: '600px 0px' },
    );

    renderObserver.observe(el);

    return () => {
      renderObserver.disconnect();
    };
  }, [pageNumber]);

  useEffect(() => {
    if (!shouldRender) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    async function renderPage() {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const viewport = page.getViewport({ scale });
      setDimensions({ width: viewport.width, height: viewport.height });

      const canvas = canvasRef.current;
      if (!canvas) return;

      const context = canvas.getContext('2d');
      if (!context) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      // PDF.js positions every glyph by explicit coordinates and requires LTR canvas direction
      // even when the app UI is in Arabic RTL (<html dir="rtl">).
      context.direction = 'ltr';
      context.clearRect(0, 0, canvas.width, canvas.height);

      renderTask = page.render({
        canvasContext: context,
        canvas,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      try {
        await renderTask.promise;
      } catch (err) {
        if ((err as Error).name !== 'RenderingCancelledException') {
          throw err;
        }
        return;
      }

      if (!cancelled && !extractedRef.current) {
        const unscaledViewport = page.getViewport({ scale: 1 });
        // Disable pdf.js worker pre-BiDi normalization so Arabic Presentation-Form-A ligatures
        // (e.g. ﰲ، ﳌ، ﱪ، ﱰ) stay atomic during BiDi reversal and are NFKC-expanded afterward.
        const textContent = await page.getTextContent({ disableNormalization: true });
        if (cancelled) return;

        const rawItems: RawPdfTextItem[] = [];
        for (const item of textContent.items) {
          if (isRawTextItem(item)) {
            rawItems.push(item);
          }
        }
        const extracted = extractPageSentences(
          rawItems,
          unscaledViewport.width,
          unscaledViewport.height,
          pageNumber,
          defaultLanguage,
          unscaledViewport.transform,
        );

        extractedRef.current = true;
        setSentences(extracted);
        onSentencesExtracted?.(pageNumber, extracted);
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber, scale, shouldRender, defaultLanguage, onSentencesExtracted]);

  useEffect(() => {
    if (!activeSentenceId) {
      lastScrolledActiveIdRef.current = null;
      return;
    }
    if (!shouldRender || !containerRef.current) return;
    if (lastScrolledActiveIdRef.current === activeSentenceId) return;

    const activeEl = containerRef.current.querySelector<HTMLElement>(
      `[data-sentence-id="${activeSentenceId}"]`,
    );
    if (activeEl) {
      lastScrolledActiveIdRef.current = activeSentenceId;
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSentenceId, sentences, shouldRender]);

  const activeSentenceOnPage = activeSentenceId
    ? sentences.find((s) => s.id === activeSentenceId) ?? null
    : null;
  const spotlightMaskId = `spotlight-mask-${pageNumber}`;
  const dimOpacity = DIM_OPACITY[focusDimIntensity];

  return (
    <div
      ref={containerRef}
      dir="ltr"
      data-page-number={pageNumber}
      style={{ width: dimensions.width, height: dimensions.height }}
      className="relative mx-auto overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-slate-800"
    >
      {shouldRender ? (
        <>
          <canvas
            ref={canvasRef}
            dir="ltr"
            style={{ filter: CANVAS_THEME_FILTER[themeMode] }}
            className="block transition-[filter] duration-200"
          />
          {focusMode && activeSentenceId && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-200"
            >
              <defs>
                <mask id={spotlightMaskId}>
                  <rect x="0" y="0" width="100" height="100" fill="white" />
                  {activeSentenceOnPage?.boxes.map((box, idx) => (
                    <rect
                      key={`cut-${idx}`}
                      x={Math.max(0, box.x * 100 - 0.5)}
                      y={Math.max(0, box.y * 100 - 0.35)}
                      width={Math.min(100, box.width * 100 + 1)}
                      height={Math.min(100, box.height * 100 + 0.7)}
                      rx="0.6"
                      fill="black"
                    />
                  ))}
                </mask>
              </defs>
              <rect
                x="0"
                y="0"
                width="100"
                height="100"
                fill={`rgba(2, 6, 23, ${dimOpacity})`}
                mask={`url(#${spotlightMaskId})`}
              />
            </svg>
          )}
          <div className="pointer-events-none absolute inset-0">
            {sentences.map((sentence) => {
              const isActive = sentence.id === activeSentenceId;
              const isHovered = sentence.id === hoveredSentenceId;
              const isSkipped = skippedSentenceIds?.has(sentence.id) ?? false;
              const isSavedHighlight = highlightedSentenceIds?.has(sentence.id) ?? false;

              return sentence.boxes.map((box, boxIdx) => (
                <button
                  key={`${sentence.id}-b${boxIdx}`}
                  type="button"
                  data-sentence-id={boxIdx === 0 ? sentence.id : undefined}
                  aria-label={sentence.text}
                  onClick={() => onSelectSentence?.(sentence)}
                  onMouseEnter={() => setHoveredSentenceId(sentence.id)}
                  onMouseLeave={() => setHoveredSentenceId(null)}
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.width * 100}%`,
                    height: `${box.height * 100}%`,
                  }}
                  className={`pointer-events-auto absolute cursor-pointer rounded-sm transition-colors focus:outline-none ${
                    isActive
                      ? 'bg-amber-300/45 ring-2 ring-amber-400/80'
                      : isSavedHighlight
                        ? 'bg-emerald-300/35 ring-1 ring-emerald-400/60'
                        : isHovered
                          ? isSkipped
                            ? 'bg-slate-400/15 ring-1 ring-dashed ring-slate-400/60'
                            : 'bg-indigo-400/20'
                          : 'bg-transparent'
                  }`}
                />
              ));
            })}
          </div>
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-900 text-xs text-slate-500">
          {pageNumber}
        </div>
      )}
    </div>
  );
}
