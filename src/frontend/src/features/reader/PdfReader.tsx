import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { BookDto } from '../../types/library';
import type { PageSentence } from '../../types/reader';
import { PdfPage } from './PdfPage';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

interface PdfReaderProps {
  book: BookDto;
  onBack: () => void;
}

const MIN_SCALE = 0.6;
const MAX_SCALE = 2.4;
const SCALE_STEP = 0.2;

export function PdfReader({ book, onBack }: PdfReaderProps) {
  const { t } = useTranslation();
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.2);
  const [baseSize, setBaseSize] = useState({ width: 612, height: 792 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sentencesByPage, setSentencesByPage] = useState<Record<number, PageSentence[]>>({});
  const [activeSentence, setActiveSentence] = useState<PageSentence | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const bookLanguage: 'en' | 'ar' = book.detectedLanguage === 1 ? 'ar' : 'en';

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setError(null);
    setSentencesByPage({});
    setActiveSentence(null);

    const loadingTask = pdfjsLib.getDocument({
      url: `/api/books/${book.id}/file`,
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
    });

    loadingTask.promise
      .then(async (doc) => {
        if (cancelled) return;
        const firstPage = await doc.getPage(1);
        const viewport = firstPage.getViewport({ scale: 1 });
        if (!cancelled) {
          setBaseSize({ width: viewport.width, height: viewport.height });
          setPdf(doc);
          setPageCount(doc.numPages);
          setCurrentPage(1);
          setPageInput('1');
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(t('reader.errorLoadPdf'));
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      void loadingTask.destroy();
    };
  }, [book.id, t]);

  const orderedSentences = useMemo(() => {
    const pages = Object.keys(sentencesByPage)
      .map(Number)
      .sort((a, b) => a - b);
    return pages.flatMap((p) => sentencesByPage[p] ?? []);
  }, [sentencesByPage]);

  const handleSentencesExtracted = useCallback((pageNum: number, sentences: PageSentence[]) => {
    setSentencesByPage((prev) => ({ ...prev, [pageNum]: sentences }));
  }, []);

  const stepSentence = useCallback(
    (delta: number) => {
      if (orderedSentences.length === 0) return;
      if (!activeSentence) {
        setActiveSentence(orderedSentences[0]);
        return;
      }
      const idx = orderedSentences.findIndex((s) => s.id === activeSentence.id);
      if (idx === -1) {
        setActiveSentence(orderedSentences[0]);
        return;
      }
      const nextIdx = Math.max(0, Math.min(orderedSentences.length - 1, idx + delta));
      setActiveSentence(orderedSentences[nextIdx]);
    },
    [orderedSentences, activeSentence],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const isRtl = document.documentElement.dir === 'rtl';
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepSentence(isRtl ? -1 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSentence(isRtl ? 1 : -1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepSentence]);

  const jumpToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(pageCount || 1, targetPage));
      setCurrentPage(clamped);
      setPageInput(String(clamped));

      const pageEl = scrollContainerRef.current?.querySelector<HTMLElement>(
        `[data-page-number="${clamped}"]`,
      );
      pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [pageCount],
  );

  const handleVisiblePage = useCallback((pageNum: number) => {
    setCurrentPage(pageNum);
    setPageInput(String(pageNum));
  }, []);

  const pageNumbers = useMemo(
    () => Array.from({ length: pageCount }, (_, i) => i + 1),
    [pageCount],
  );

  return (
    <div className="flex h-[calc(100vh-73px)] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-indigo-500"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            <span>{t('reader.backToLibrary')}</span>
          </button>
          <h2 className="truncate text-sm font-semibold text-slate-100">{book.title}</h2>
          <span className="shrink-0 rounded bg-indigo-950 px-2 py-0.5 text-xs font-semibold text-indigo-300">
            {bookLanguage === 'ar' ? 'AR' : 'EN'}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number.parseInt(pageInput, 10);
              if (!Number.isNaN(parsed)) {
                jumpToPage(parsed);
              }
            }}
            className="flex items-center gap-1.5 text-sm"
          >
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label={t('reader.prevPage')}
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              className="w-12 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-center text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
            <span className="text-slate-400">{t('reader.pageOf', { total: pageCount })}</span>
            <button
              type="button"
              onClick={() => jumpToPage(currentPage + 1)}
              disabled={currentPage >= pageCount}
              aria-label={t('reader.nextPage')}
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </form>

          <div className="flex items-center gap-1 border-s border-slate-700 ps-3">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(MIN_SCALE, +(s - SCALE_STEP).toFixed(2)))}
              aria-label={t('reader.zoomOut')}
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="w-12 text-center text-xs font-medium text-slate-300">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(MAX_SCALE, +(s + SCALE_STEP).toFixed(2)))}
              aria-label={t('reader.zoomIn')}
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setScale(1.2)}
              aria-label={t('reader.resetZoom')}
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-auto bg-slate-950 px-4 py-6">
        {loading && (
          <p className="mt-16 text-center text-sm text-slate-400">{t('reader.loadingPdf')}</p>
        )}

        {error && (
          <div className="mx-auto mt-8 max-w-md rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-3 text-center text-sm text-rose-200">
            {error}
          </div>
        )}

        {pdf && !loading && (
          <div className="flex flex-col items-center gap-6">
            {pageNumbers.map((pageNum) => (
              <PdfPage
                key={pageNum}
                pdf={pdf}
                pageNumber={pageNum}
                scale={scale}
                defaultWidth={baseSize.width}
                defaultHeight={baseSize.height}
                defaultLanguage={bookLanguage}
                activeSentenceId={activeSentence?.id ?? null}
                onBecomeVisible={handleVisiblePage}
                onSentencesExtracted={handleSentencesExtracted}
                onSelectSentence={setActiveSentence}
              />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-slate-800 bg-slate-900/95 px-4 py-2.5">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepSentence(-1)}
              disabled={orderedSentences.length === 0}
              aria-label={t('reader.prevSentence')}
              className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:border-indigo-500 disabled:opacity-40"
            >
              <SkipBack className="h-4 w-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => stepSentence(1)}
              disabled={orderedSentences.length === 0}
              aria-label={t('reader.nextSentence')}
              className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:border-indigo-500 disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>
          <p
            dir={activeSentence?.language === 'ar' ? 'rtl' : 'ltr'}
            className="line-clamp-1 flex-1 text-start text-sm text-slate-300"
          >
            {activeSentence ? activeSentence.text : t('reader.clickSentenceHint')}
          </p>
        </div>
      </div>
    </div>
  );
}
