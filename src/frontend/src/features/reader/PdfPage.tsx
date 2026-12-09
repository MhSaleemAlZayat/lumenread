import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  defaultWidth: number;
  defaultHeight: number;
  onBecomeVisible?: (pageNumber: number) => void;
}

export function PdfPage({
  pdf,
  pageNumber,
  scale,
  defaultWidth,
  defaultHeight,
  onBecomeVisible,
}: PdfPageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);
  const [dimensions, setDimensions] = useState({
    width: defaultWidth * scale,
    height: defaultHeight * scale,
  });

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

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && onBecomeVisible) {
            onBecomeVisible(pageNumber);
          }
        }
      },
      { threshold: 0.5 },
    );

    renderObserver.observe(el);
    visibilityObserver.observe(el);

    return () => {
      renderObserver.disconnect();
      visibilityObserver.disconnect();
    };
  }, [pageNumber, onBecomeVisible]);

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

      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderTask = page.render({ canvasContext: context, canvas, viewport });
      try {
        await renderTask.promise;
      } catch (err) {
        if ((err as Error).name !== 'RenderingCancelledException') {
          throw err;
        }
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber, scale, shouldRender]);

  return (
    <div
      ref={containerRef}
      data-page-number={pageNumber}
      style={{ width: dimensions.width, height: dimensions.height }}
      className="relative mx-auto overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-slate-800"
    >
      {shouldRender ? (
        <canvas ref={canvasRef} className="block" />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-900 text-xs text-slate-500">
          {pageNumber}
        </div>
      )}
    </div>
  );
}
