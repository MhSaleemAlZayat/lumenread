import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Filter,
  Focus,
  History,
  Palette,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useMediaSession } from '../../hooks/useMediaSession';
import { assessExtractedTextQuality } from '../../services/arabicTextNormalizer';
import { AudioQueueController } from '../../services/audioQueue';
import {
  createBookmark,
  deleteBookmark,
  listBookmarks,
  updateBookmark,
} from '../../services/bookmarksApi';
import { estimateReadingEta } from '../../services/etaCalculator';
import { getReadingProgress, saveReadingProgress } from '../../services/progressApi';
import { computeSkippedSentenceIds } from '../../services/smartTextFilter';
import { listVoices, prepareKokoroAudio } from '../../services/ttsApi';
import type { BookmarkDto, BookmarkKind } from '../../types/bookmark';
import type { BookDto } from '../../types/library';
import type { ReadingProgressDto, ThemeMode } from '../../types/progress';
import type { PageSentence } from '../../types/reader';
import type { VoiceDto } from '../../types/tts';
import { BookmarksSidebar } from '../bookmarks/BookmarksSidebar';
import { PlayerBar } from '../player/PlayerBar';
import { PdfPage, type FocusDimIntensity } from './PdfPage';
import { SprintTimer } from './SprintTimer';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

interface PdfReaderProps {
  book: BookDto;
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
  onBack: () => void;
}

const MIN_SCALE = 0.6;
const MAX_SCALE = 2.4;
const SCALE_STEP = 0.2;

export function PdfReader({ book, themeMode, onThemeModeChange, onBack }: PdfReaderProps) {
  const { t } = useTranslation();
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.2);
  const [baseSize, setBaseSize] = useState({ width: 612, height: 792 });
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const [sentencesByPage, setSentencesByPage] = useState<Record<number, PageSentence[]>>({});
  const [activeSentence, setActiveSentence] = useState<PageSentence | null>(null);
  const [pendingResume, setPendingResume] = useState<ReadingProgressDto | null>(null);

  const [voices, setVoices] = useState<VoiceDto[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1.0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [kokoroPreparation, setKokoroPreparation] = useState<{
    isPreparing: boolean;
    completed: number;
    total: number;
  } | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [focusDimIntensity, setFocusDimIntensity] = useState<FocusDimIntensity>('medium');
  const [skipHeaders, setSkipHeaders] = useState(true);
  const [contextRewind, setContextRewind] = useState(true);
  const [sprintDoneBanner, setSprintDoneBanner] = useState(false);
  const [bookmarks, setBookmarks] = useState<BookmarkDto[]>([]);
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [textQualityWarningDismissed, setTextQualityWarningDismissed] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const queueRef = useRef<AudioQueueController | null>(null);
  const preparationControllerRef = useRef<AbortController | null>(null);
  const preparationSentenceIdRef = useRef<string | null>(null);
  const scrolledToResumePageRef = useRef<number | null>(null);
  const pendingRestoredSentenceIdRef = useRef<string | null>(null);
  const progressLoadedRef = useRef(false);
  const isAnchoringRef = useRef(false);
  const anchorUnlockTimerRef = useRef<number | null>(null);
  const prevScaleRef = useRef(scale);
  const activeSentenceRef = useRef<PageSentence | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pendingBookmarkJumpRef = useRef<{ pageNumber: number; sentenceIndex: number } | null>(null);
  const latestStateRef = useRef({
    pageNumber: 1,
    sentenceIndex: 0,
    pageCount: 0,
    voiceId: null as string | null,
    speed: 1.0,
  });

  const bookLanguage: 'en' | 'ar' = book.detectedLanguage === 1 ? 'ar' : 'en';

  // Initialize audio queue controller once per reader mount
  useEffect(() => {
    const queue = new AudioQueueController({
      onActiveSentenceChange: (sentence) => {
        setActiveSentence(sentence);
        setCurrentPage(sentence.pageNumber);
        setPageInput(String(sentence.pageNumber));
      },
      onPlaybackStateChange: (playing, buffering) => {
        setIsPlaying(playing);
        setIsBuffering(buffering);
      },
      onError: (msg) => setPlayerError(msg),
    });
    queueRef.current = queue;
    return () => {
      preparationControllerRef.current?.abort();
      preparationSentenceIdRef.current = null;
      queue.dispose();
      queueRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (
      preparationControllerRef.current &&
      preparationSentenceIdRef.current !== activeSentence?.id
    ) {
      preparationControllerRef.current.abort();
      preparationControllerRef.current = null;
      preparationSentenceIdRef.current = null;
      setKokoroPreparation(null);
    }
  }, [activeSentence?.id]);

  // Load available local Kokoro/Piper voices + saved per-book progress & voice/speed
  useEffect(() => {
    const controller = new AbortController();
    progressLoadedRef.current = false;
    scrolledToResumePageRef.current = null;
    pendingRestoredSentenceIdRef.current = null;
    setPendingResume(null);

    void Promise.allSettled([
      listVoices(undefined, controller.signal),
      getReadingProgress(book.id, controller.signal),
    ]).then(([voicesResult, progressResult]) => {
      if (controller.signal.aborted) return;

      const available = voicesResult.status === 'fulfilled' ? voicesResult.value : [];
      const saved = progressResult.status === 'fulfilled' ? progressResult.value : null;

      setVoices(available);

      const savedVoiceValid =
        saved?.preferredVoiceId &&
        available.some((v) => v.id === saved.preferredVoiceId)
          ? saved.preferredVoiceId
          : null;

      const fallbackVoice =
        available.find((v) => v.language === book.detectedLanguage && v.engine === 1) ??
        available.find((v) => v.language === book.detectedLanguage) ??
        available[0] ??
        null;

      const resolvedVoiceId = savedVoiceValid ?? fallbackVoice?.id ?? null;
      setSelectedVoiceId(resolvedVoiceId);
      queueRef.current?.setVoice(resolvedVoiceId);

      if (saved?.preferredSpeed && saved.preferredSpeed >= 0.5 && saved.preferredSpeed <= 2.5) {
        setSpeed(saved.preferredSpeed);
        queueRef.current?.setSpeed(saved.preferredSpeed);
      }

      if (saved && (saved.pageNumber > 1 || saved.sentenceIndex > 0)) {
        setPendingResume(saved);
      }
      progressLoadedRef.current = true;
    });

    return () => controller.abort();
  }, [book.id, book.detectedLanguage]);

  // Load bookmarks & highlights for this book
  useEffect(() => {
    const controller = new AbortController();
    void listBookmarks(book.id, controller.signal)
      .then((items) => setBookmarks(items))
      .catch(() => {
        // Ignore if offline
      });
    return () => controller.abort();
  }, [book.id]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const handleSaveCurrentSentence = useCallback(
    async (kind: BookmarkKind) => {
      const sentence = activeSentenceRef.current;
      if (!sentence) {
        showToast(t('bookmarks.selectSentenceFirst'));
        return;
      }

      try {
        const created = await createBookmark(book.id, {
          pageNumber: sentence.pageNumber,
          sentenceIndex: sentence.sentenceIndex,
          textSnippet: sentence.text,
          kind,
          color: kind === 1 ? 'emerald' : 'amber',
        });
        setBookmarks((prev) =>
          [...prev, created].sort(
            (a, b) => a.pageNumber - b.pageNumber || a.sentenceIndex - b.sentenceIndex,
          ),
        );
        showToast(kind === 1 ? t('bookmarks.highlightSaved') : t('bookmarks.bookmarkSaved'));
      } catch {
        showToast(t('bookmarks.saveFailed'));
      }
    },
    [book.id, showToast, t],
  );

  const highlightedSentenceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const b of bookmarks) {
      if (b.kind === 1) {
        ids.add(`p${b.pageNumber}-s${b.sentenceIndex}`);
      }
    }
    return ids;
  }, [bookmarks]);

  // Load PDF document
  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setErrorKey(null);
    setSentencesByPage({});
    setActiveSentence(null);
    setTextQualityWarningDismissed(false);
    queueRef.current?.stop();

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
          setErrorKey('reader.errorLoadPdf');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      void loadingTask.destroy();
    };
  }, [book.id]);

  const skippedSentenceIds = useMemo(
    () => (skipHeaders ? computeSkippedSentenceIds(sentencesByPage) : new Set<string>()),
    [skipHeaders, sentencesByPage],
  );

  const orderedSentences = useMemo(() => {
    const pages = Object.keys(sentencesByPage)
      .map(Number)
      .sort((a, b) => a - b);
    const all = pages.flatMap((p) => sentencesByPage[p] ?? []);
    return skipHeaders ? all.filter((s) => !skippedSentenceIds.has(s.id)) : all;
  }, [sentencesByPage, skipHeaders, skippedSentenceIds]);

  const textQuality = useMemo(
    () =>
      assessExtractedTextQuality(
        orderedSentences.slice(0, 80).map((s) => s.text),
        bookLanguage,
      ),
    [orderedSentences, bookLanguage],
  );

  useEffect(() => {
    const queue = queueRef.current;
    if (!queue) return;

    queue.setSentences(orderedSentences);

    const restoredId = pendingRestoredSentenceIdRef.current;
    if (restoredId) {
      if (orderedSentences.some((s) => s.id === restoredId)) {
        queue.setRestoredPosition(restoredId);
        pendingRestoredSentenceIdRef.current = null;
      }
    } else if (activeSentenceRef.current) {
      queue.syncIdlePosition(activeSentenceRef.current.id);
    }
  }, [orderedSentences]);

  useEffect(() => {
    queueRef.current?.setContextRewind(contextRewind, 1);
  }, [contextRewind]);

  // Restore saved active sentence deterministically once its page's sentences are extracted,
  // regardless of whether the PDF or getReadingProgress() resolved first.
  useEffect(() => {
    if (!pendingResume) return;
    const pageSentences = sentencesByPage[pendingResume.pageNumber];
    if (!pageSentences || pageSentences.length === 0) return;

    const target = pageSentences[pendingResume.sentenceIndex] ?? pageSentences[0] ?? null;
    if (target) {
      setActiveSentence(target);
      setCurrentPage(target.pageNumber);
      setPageInput(String(target.pageNumber));
      pendingRestoredSentenceIdRef.current = target.id;
      queueRef.current?.setRestoredPosition(target.id);
    }
    setPendingResume(null);
  }, [pendingResume, sentencesByPage]);

  const handleSentencesExtracted = useCallback((pageNum: number, sentences: PageSentence[]) => {
    setSentencesByPage((prev) => ({ ...prev, [pageNum]: sentences }));

    const pendingJump = pendingBookmarkJumpRef.current;
    if (pendingJump && pendingJump.pageNumber === pageNum) {
      const target = sentences[pendingJump.sentenceIndex] ?? sentences[0] ?? null;
      if (target) {
        setActiveSentence(target);
      }
      pendingBookmarkJumpRef.current = null;
    }
  }, []);

  const handleSelectSentence = useCallback(
    (sentence: PageSentence) => {
      setPendingResume(null);
      pendingRestoredSentenceIdRef.current = null;
      setActiveSentence(sentence);
      setCurrentPage(sentence.pageNumber);
      setPageInput(String(sentence.pageNumber));
      if (!selectedVoiceId) return;

      const isSkippedOrMissing =
        (skipHeaders && skippedSentenceIds.has(sentence.id)) ||
        !orderedSentences.some((s) => s.id === sentence.id);
      if (isSkippedOrMissing) {
        // User explicitly clicked a skipped or freshly-extracted sentence: ensure it is in queue
        const allPages = Object.keys(sentencesByPage)
          .map(Number)
          .sort((a, b) => a - b);
        const withClicked = allPages
          .flatMap((p) => sentencesByPage[p] ?? [])
          .filter((s) => s.id === sentence.id || !skippedSentenceIds.has(s.id));
        if (!withClicked.some((s) => s.id === sentence.id)) {
          withClicked.push(sentence);
        }
        queueRef.current?.setSentences(withClicked);
      }
      void queueRef.current?.playFromSentence(sentence.id);
    },
    [selectedVoiceId, skipHeaders, skippedSentenceIds, sentencesByPage, orderedSentences],
  );

  const cancelKokoroPreparation = useCallback(() => {
    preparationControllerRef.current?.abort();
    preparationControllerRef.current = null;
    preparationSentenceIdRef.current = null;
    setKokoroPreparation(null);
  }, []);

  const handlePlaybackToggle = useCallback(() => {
    cancelKokoroPreparation();
    queueRef.current?.togglePlayPause();
  }, [cancelKokoroPreparation]);

  const handlePlaybackStep = useCallback((delta: number) => {
    cancelKokoroPreparation();
    queueRef.current?.step(delta);
  }, [cancelKokoroPreparation]);

  const handleSpeedChange = useCallback((nextSpeed: number) => {
    cancelKokoroPreparation();
    const clamped = Math.max(0.5, Math.min(2.5, Math.round(nextSpeed * 10) / 10));
    setSpeed(clamped);
    queueRef.current?.setSpeed(clamped);
  }, [cancelKokoroPreparation]);

  const handleVoiceChange = useCallback((voiceId: string) => {
    cancelKokoroPreparation();
    setSelectedVoiceId(voiceId);
    queueRef.current?.setVoice(voiceId);
  }, [cancelKokoroPreparation]);

  const handlePrepareKokoroAudio = useCallback(async () => {
    if (!selectedVoiceId?.startsWith('kokoro_') || !activeSentence || isPlaying) return;

    const activeIndex = orderedSentences.findIndex((sentence) => sentence.id === activeSentence.id);
    if (activeIndex < 0) return;

    cancelKokoroPreparation();
    const controller = new AbortController();
    preparationControllerRef.current = controller;
    preparationSentenceIdRef.current = activeSentence.id;
    const texts = orderedSentences.slice(activeIndex, activeIndex + 10).map((sentence) => sentence.text);
    setPlayerError(null);
    setKokoroPreparation({ isPreparing: true, completed: 0, total: texts.length });

    try {
      await prepareKokoroAudio(
        texts,
        selectedVoiceId,
        speed,
        controller.signal,
        (completed, total) => {
          if (!controller.signal.aborted) {
            setKokoroPreparation({ isPreparing: true, completed, total });
          }
        },
      );
      if (!controller.signal.aborted) {
        setKokoroPreparation({ isPreparing: false, completed: texts.length, total: texts.length });
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setKokoroPreparation(null);
        setPlayerError(err instanceof Error ? err.message : t('player.prepareKokoroFailed'));
      }
    } finally {
      if (preparationControllerRef.current === controller) {
        preparationControllerRef.current = null;
        preparationSentenceIdRef.current = null;
      }
    }
  }, [activeSentence, cancelKokoroPreparation, isPlaying, orderedSentences, selectedVoiceId, speed, t]);

  const handleSprintExpired = useCallback(() => {
    queueRef.current?.requestPauseAfterCurrentSentence(() => {
      setSprintDoneBanner(true);
    });
  }, []);

  const handleCancelPendingPause = useCallback(() => {
    queueRef.current?.cancelPendingGracefulPause();
    setSprintDoneBanner(false);
  }, []);

  // Keyboard shortcuts: Space (Play/Pause), Left/Right (Prev/Next sentence), [ / ] (Speed)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const isRtl = document.documentElement.dir === 'rtl';
      if (e.code === 'Space') {
        e.preventDefault();
        handlePlaybackToggle();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handlePlaybackStep(isRtl ? -1 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePlaybackStep(isRtl ? 1 : -1);
      } else if (e.key === '[') {
        e.preventDefault();
        handleSpeedChange(speed - 0.1);
      } else if (e.key === ']') {
        e.preventDefault();
        handleSpeedChange(speed + 0.1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFocusMode((prev) => !prev);
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        void handleSaveCurrentSentence(0);
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        void handleSaveCurrentSentence(1);
      } else if (e.key === 'PageDown' || e.key === 'PageUp') {
        const container = scrollContainerRef.current;
        if (container && document.activeElement !== container) {
          e.preventDefault();
          const delta = container.clientHeight * 0.85 * (e.key === 'PageDown' ? 1 : -1);
          container.scrollBy({ top: delta, behavior: 'smooth' });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [speed, handleSpeedChange, handleSaveCurrentSentence, handlePlaybackStep, handlePlaybackToggle]);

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

  // Track current visible page accurately at any zoom level via scroll anchor
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !pdf || loading) return;

    let rafId: number | null = null;

    const updateCurrentPageFromScroll = () => {
      rafId = null;
      if (isAnchoringRef.current) return;

      const containerRect = container.getBoundingClientRect();
      const anchorY = containerRect.top + containerRect.height * 0.35;
      const pageEls = container.querySelectorAll<HTMLElement>('[data-page-number]');

      let bestPage = 1;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const el of pageEls) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorY && rect.bottom >= anchorY) {
          bestPage = Number(el.dataset.pageNumber) || 1;
          break;
        }
        const distance = Math.min(Math.abs(rect.top - anchorY), Math.abs(rect.bottom - anchorY));
        if (distance < bestDistance) {
          bestDistance = distance;
          bestPage = Number(el.dataset.pageNumber) || 1;
        }
      }

      setCurrentPage((prev) => {
        if (prev !== bestPage) {
          setPageInput(String(bestPage));
          return bestPage;
        }
        return prev;
      });
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateCurrentPageFromScroll);
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [pdf, loading]);

  const anchorToCurrentPosition = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    isAnchoringRef.current = true;
    if (anchorUnlockTimerRef.current !== null) {
      window.clearTimeout(anchorUnlockTimerRef.current);
    }

    const active = activeSentenceRef.current;
    const targetPage = active?.pageNumber ?? latestStateRef.current.pageNumber;

    window.requestAnimationFrame(() => {
      const sentenceEl = active
        ? container.querySelector<HTMLElement>(`[data-sentence-id="${active.id}"]`)
        : null;

      if (sentenceEl) {
        sentenceEl.scrollIntoView({ behavior: 'instant', block: 'center' });
      } else {
        const pageEl = container.querySelector<HTMLElement>(
          `[data-page-number="${targetPage}"]`,
        );
        pageEl?.scrollIntoView({ behavior: 'instant', block: 'start' });
      }

      setCurrentPage(targetPage);
      setPageInput(String(targetPage));

      anchorUnlockTimerRef.current = window.setTimeout(() => {
        isAnchoringRef.current = false;
        anchorUnlockTimerRef.current = null;
      }, 180);
    });
  }, []);

  // Preserve current page / active sentence when zooming in, out, or resetting
  useLayoutEffect(() => {
    if (prevScaleRef.current === scale) return;
    prevScaleRef.current = scale;
    if (!pdf || loading) return;
    anchorToCurrentPosition();
  }, [scale, pdf, loading, anchorToCurrentPosition]);

  // Preserve current page / active sentence when window is maximized, minimized, or resized
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !pdf || loading) return;

    let lastWidth = container.clientWidth;
    let lastHeight = container.clientHeight;
    let resizeTimer: number | null = null;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (Math.abs(width - lastWidth) < 2 && Math.abs(height - lastHeight) < 2) {
        return;
      }
      lastWidth = width;
      lastHeight = height;

      isAnchoringRef.current = true;
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        anchorToCurrentPosition();
        resizeTimer = null;
      }, 60);
    });

    observer.observe(container);
    return () => {
      observer.disconnect();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      if (anchorUnlockTimerRef.current !== null) window.clearTimeout(anchorUnlockTimerRef.current);
    };
  }, [pdf, loading, anchorToCurrentPosition]);

  // Scroll to saved page once PDF pages are mounted AND saved progress is known
  useEffect(() => {
    if (!pdf || loading || !pendingResume || pendingResume.pageNumber <= 1) return;
    if (scrolledToResumePageRef.current === pendingResume.pageNumber) return;

    scrolledToResumePageRef.current = pendingResume.pageNumber;
    const timer = window.setTimeout(() => {
      jumpToPage(pendingResume.pageNumber);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [pdf, loading, pendingResume, jumpToPage]);

  // If playback advances to a sentence whose page is currently off-screen (unrendered),
  // scroll that page container into view so PdfPage renders and highlights the active sentence.
  useEffect(() => {
    if (!activeSentence || !pdf || loading) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const sentenceEl = container.querySelector<HTMLElement>(
      `[data-sentence-id="${activeSentence.id}"]`,
    );
    if (!sentenceEl) {
      const pageEl = container.querySelector<HTMLElement>(
        `[data-page-number="${activeSentence.pageNumber}"]`,
      );
      pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeSentence, pdf, loading]);

  // Keep latest state ref synced for keepalive flush & resize/zoom anchoring
  useEffect(() => {
    activeSentenceRef.current = activeSentence;
    latestStateRef.current = {
      pageNumber: activeSentence?.pageNumber ?? currentPage,
      sentenceIndex: activeSentence?.sentenceIndex ?? 0,
      pageCount,
      voiceId: selectedVoiceId,
      speed,
    };
  }, [activeSentence, currentPage, pageCount, selectedVoiceId, speed]);

  // Debounced auto-save reading progress & per-book voice/speed
  useEffect(() => {
    if (!progressLoadedRef.current || pageCount <= 0) return;

    const page = activeSentence?.pageNumber ?? currentPage;
    const sentenceIdx = activeSentence?.sentenceIndex ?? 0;
    const percent = Math.min(100, Math.max(0, (page / pageCount) * 100));

    const timer = window.setTimeout(() => {
      void saveReadingProgress(book.id, {
        pageNumber: page,
        sentenceIndex: sentenceIdx,
        percentComplete: Math.round(percent * 10) / 10,
        preferredVoiceId: selectedVoiceId,
        preferredSpeed: speed,
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [book.id, currentPage, pageCount, activeSentence, selectedVoiceId, speed]);

  // Flush reading progress with keepalive when leaving reader or hiding tab
  useEffect(() => {
    const flush = () => {
      const s = latestStateRef.current;
      if (!progressLoadedRef.current || s.pageCount <= 0) return;
      const percent = Math.min(100, Math.max(0, (s.pageNumber / s.pageCount) * 100));
      void saveReadingProgress(
        book.id,
        {
          pageNumber: s.pageNumber,
          sentenceIndex: s.sentenceIndex,
          percentComplete: Math.round(percent * 10) / 10,
          preferredVoiceId: s.voiceId,
          preferredSpeed: s.speed,
        },
        true,
      );
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush();
    };
  }, [book.id]);

  const handleJumpToBookmark = useCallback(
    (item: BookmarkDto) => {
      const pageSentences = sentencesByPage[item.pageNumber];
      const existing = pageSentences?.[item.sentenceIndex];
      if (existing) {
        setActiveSentence(existing);
        if (selectedVoiceId) {
          void queueRef.current?.playFromSentence(existing.id);
        }
      } else {
        pendingBookmarkJumpRef.current = {
          pageNumber: item.pageNumber,
          sentenceIndex: item.sentenceIndex,
        };
      }
      jumpToPage(item.pageNumber);
    },
    [sentencesByPage, selectedVoiceId, jumpToPage],
  );

  const handleUpdateBookmarkNote = useCallback(
    async (bookmarkId: string, note: string) => {
      const updated = await updateBookmark(book.id, bookmarkId, { note });
      setBookmarks((prev) => prev.map((b) => (b.id === bookmarkId ? updated : b)));
    },
    [book.id],
  );

  const handleDeleteBookmark = useCallback(
    async (bookmarkId: string) => {
      await deleteBookmark(book.id, bookmarkId);
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    },
    [book.id],
  );

  const handleMediaPlay = useCallback(() => {
    if (!isPlaying) handlePlaybackToggle();
  }, [handlePlaybackToggle, isPlaying]);

  const handleMediaPause = useCallback(() => {
    if (isPlaying) queueRef.current?.pause();
  }, [isPlaying]);

  const handleMediaPrev = useCallback(() => {
    handlePlaybackStep(-1);
  }, [handlePlaybackStep]);

  const handleMediaNext = useCallback(() => {
    handlePlaybackStep(1);
  }, [handlePlaybackStep]);

  useMediaSession({
    bookTitle: book.title,
    currentPage,
    pageCount,
    isPlaying,
    onPlay: handleMediaPlay,
    onPause: handleMediaPause,
    onPreviousSentence: handleMediaPrev,
    onNextSentence: handleMediaNext,
  });

  const readingEta = useMemo(() => {
    if (pageCount <= 0) return null;
    const activeOnCurrentPage =
      activeSentence && activeSentence.pageNumber === currentPage ? activeSentence.id : null;
    return estimateReadingEta(
      orderedSentences,
      activeOnCurrentPage,
      currentPage,
      pageCount,
      speed,
      bookLanguage,
    );
  }, [orderedSentences, activeSentence, currentPage, pageCount, speed, bookLanguage]);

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

          <div className="flex items-center gap-1.5 border-s border-slate-700 ps-3">
            <button
              type="button"
              onClick={() => setFocusMode((prev) => !prev)}
              aria-pressed={focusMode}
              title={t('reader.focusModeTooltip')}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                focusMode
                  ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-500'
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              <span>{t('reader.focusMode')}</span>
            </button>

            {focusMode && (
              <select
                aria-label={t('reader.dimIntensity')}
                value={focusDimIntensity}
                onChange={(e) => setFocusDimIntensity(e.target.value as FocusDimIntensity)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="low">{t('reader.dimLow')}</option>
                <option value="medium">{t('reader.dimMedium')}</option>
                <option value="high">{t('reader.dimHigh')}</option>
              </select>
            )}
          </div>

          <label className="flex items-center gap-1.5 border-s border-slate-700 ps-3 text-xs text-slate-300">
            <Palette className="h-3.5 w-3.5 text-indigo-400" />
            <select
              aria-label={t('reader.pdfTheme')}
              value={themeMode}
              onChange={(e) => onThemeModeChange(Number(e.target.value) as ThemeMode)}
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              <option value={0}>{t('reader.themeOriginal')}</option>
              <option value={1}>{t('reader.themeSepia')}</option>
              <option value={2}>{t('reader.themeDark')}</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setSkipHeaders((prev) => !prev)}
            aria-pressed={skipHeaders}
            title={t('reader.skipHeadersTooltip')}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              skipHeaders
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700 bg-slate-800 text-slate-400 hover:border-slate-600'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>{t('reader.skipHeaders')}</span>
          </button>

          <button
            type="button"
            onClick={() => setContextRewind((prev) => !prev)}
            aria-pressed={contextRewind}
            title={t('reader.contextRewindTooltip')}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              contextRewind
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-800 text-slate-400 hover:border-slate-600'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>{t('reader.contextRewind')}</span>
          </button>

          <div className="border-s border-slate-700 ps-3">
            <SprintTimer
              onSprintExpired={handleSprintExpired}
              onCancelPendingPause={handleCancelPendingPause}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowBookmarks((prev) => !prev)}
            aria-pressed={showBookmarks}
            title={t('bookmarks.toggleTooltip')}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              showBookmarks
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-500'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>{bookmarks.length}</span>
          </button>
        </div>
      </div>

      {textQuality.isLikelyCorrupted && !textQualityWarningDismissed && (
        <div className="border-b border-amber-700/60 bg-amber-950/70 px-4 py-2 text-xs text-amber-100">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-start">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{t('reader.corruptedTextWarning')}</span>
            </div>
            <button
              type="button"
              onClick={() => setTextQualityWarningDismissed(true)}
              className="shrink-0 rounded-md border border-amber-700/70 px-2.5 py-1 text-xs font-medium text-amber-200 transition hover:bg-amber-900/60"
            >
              {t('sprint.dismiss')}
            </button>
          </div>
        </div>
      )}

      <div className="relative flex flex-1 overflow-hidden">
        {toastMessage && (
          <div className="pointer-events-none fixed bottom-24 start-1/2 z-40 -translate-x-1/2 rounded-full border border-indigo-500/40 bg-slate-900/95 px-4 py-1.5 text-xs font-medium text-slate-100 shadow-lg backdrop-blur">
            {toastMessage}
          </div>
        )}

        <div ref={scrollContainerRef} className="flex-1 overflow-auto bg-slate-950 px-4 py-6">
          {loading && (
            <p className="mt-16 text-center text-sm text-slate-400">{t('reader.loadingPdf')}</p>
          )}

          {errorKey && (
            <div className="mx-auto mt-8 max-w-md rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-3 text-center text-sm text-rose-200">
              {t(errorKey)}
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
                  focusMode={focusMode}
                  focusDimIntensity={focusDimIntensity}
                  themeMode={themeMode}
                  skippedSentenceIds={skippedSentenceIds}
                  highlightedSentenceIds={highlightedSentenceIds}
                  onSentencesExtracted={handleSentencesExtracted}
                  onSelectSentence={handleSelectSentence}
                />
              ))}
            </div>
          )}
        </div>

        {showBookmarks && (
          <BookmarksSidebar
            bookmarks={bookmarks}
            onJumpTo={handleJumpToBookmark}
            onUpdateNote={handleUpdateBookmarkNote}
            onDelete={handleDeleteBookmark}
            onClose={() => setShowBookmarks(false)}
          />
        )}
      </div>

      {sprintDoneBanner && (
        <div className="border-t border-violet-700/60 bg-violet-950/80 px-4 py-2.5 text-sm text-violet-100">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <span>{t('sprint.completeMessage')}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSprintDoneBanner(false);
                  handlePlaybackToggle();
                }}
                className="rounded-lg bg-violet-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-violet-500"
              >
                {t('sprint.continue')}
              </button>
              <button
                type="button"
                onClick={() => setSprintDoneBanner(false)}
                className="rounded-lg border border-violet-700 px-3 py-1 text-xs font-medium text-violet-200 transition hover:bg-violet-900"
              >
                {t('sprint.dismiss')}
              </button>
            </div>
          </div>
        </div>
      )}

      <PlayerBar
        voices={voices}
        selectedVoiceId={selectedVoiceId}
        speed={speed}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        hasSentences={orderedSentences.length > 0}
        activeSentence={activeSentence}
        eta={readingEta}
        error={playerError}
        onTogglePlay={handlePlaybackToggle}
        onStep={handlePlaybackStep}
        onSpeedChange={handleSpeedChange}
        onVoiceChange={handleVoiceChange}
        onPrepareKokoroAudio={() => void handlePrepareKokoroAudio()}
        preparation={kokoroPreparation}
      />
    </div>
  );
}
