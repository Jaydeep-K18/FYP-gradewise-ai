import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, Maximize2, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import type { AnswerRegion, Submission } from '@gradewise/shared';
import { IconButton } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { boxToStyle, nextRotation, rotatedFrame } from '@/lib/regions';
import type { Rotation } from '@/lib/regions';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

export interface ViewerState {
  /** Submission-wide page number (1-based). */
  page: number;
  zoom: number;
  rotation: Rotation;
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
export const ZOOM_STEP = 0.25;
export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

const A4_ASPECT = 1.414;

function useElementWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (): void => setWidth(el.clientWidth);
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, width];
}

export function DocumentViewer({
  submission,
  regions,
  markedPages,
  state,
  onChange,
}: {
  submission: Submission;
  /** Answer regions; with the HTR engine these are individual lines, and `low` marks low recogniser confidence. */
  regions: (AnswerRegion & { low?: boolean })[];
  /** Pages that contain the selected answer, flagged in the page strip. */
  markedPages: number[];
  state: ViewerState;
  onChange: (next: Partial<ViewerState>) => void;
}) {
  const [scrollRef, containerWidth] = useElementWidth<HTMLDivElement>();
  const firstRegionRef = useRef<HTMLDivElement>(null);
  const [aspects, setAspects] = useState<Record<string, number>>({});

  const pageCount = submission.pages.length;
  const ref = submission.pages.find((p) => p.page === state.page) ?? submission.pages[0];
  const file = ref ? submission.files[ref.fileIndex] : undefined;
  const url = ref ? `/api/submissions/${submission.id}/files/${ref.fileIndex}` : '';
  const pdfSource = useMemo(() => ({ url, withCredentials: true }), [url]);
  const key = ref ? `${ref.fileIndex}:${ref.pageInFile}` : '';
  const aspect = aspects[key] ?? A4_ASPECT;
  const setAspect = (a: number): void => {
    if (Number.isFinite(a) && a > 0) setAspects((prev) => (prev[key] === a ? prev : { ...prev, [key]: a }));
  };

  const odd = state.rotation === 90 || state.rotation === 270;
  const available = Math.max(240, containerWidth - 32);
  const outerWidth = available * state.zoom;
  const pageWidth = odd ? outerWidth / aspect : outerWidth;
  const pageHeight = pageWidth * aspect;
  const frame = rotatedFrame(pageWidth, pageHeight, state.rotation);

  const pageRegions = regions.filter((r) => r.page === state.page);
  const regionKey = JSON.stringify(pageRegions);

  useEffect(() => {
    firstRegionRef.current?.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  }, [regionKey, state.page, aspects]);

  const go = (delta: number): void => {
    const idx = submission.pages.findIndex((p) => p.page === (ref?.page ?? 1));
    const target = submission.pages[idx + delta];
    if (target) onChange({ page: target.page });
  };
  const currentIndex = ref ? submission.pages.findIndex((p) => p.page === ref.page) : 0;

  return (
    <section aria-label="Original answer sheet" className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex items-center gap-1">
          <IconButton label="Previous page" disabled={currentIndex <= 0} onClick={() => go(-1)}>
            <ChevronLeft className="size-4" aria-hidden />
          </IconButton>
          <span className="min-w-20 text-center text-sm tabular-nums text-fg" aria-live="polite">
            Page {currentIndex + 1} / {pageCount}
          </span>
          <IconButton label="Next page" disabled={currentIndex >= pageCount - 1} onClick={() => go(1)}>
            <ChevronRight className="size-4" aria-hidden />
          </IconButton>
        </div>
        {file && <p className="hidden min-w-0 flex-1 truncate text-center text-xs text-fg-subtle xl:block">{file.originalName}</p>}
        <div className="flex items-center gap-1">
          <IconButton label="Zoom out (−)" disabled={state.zoom <= ZOOM_MIN} onClick={() => onChange({ zoom: clampZoom(state.zoom - ZOOM_STEP) })}>
            <ZoomOut className="size-4" aria-hidden />
          </IconButton>
          <span className="w-12 text-center text-sm tabular-nums text-fg-muted">{Math.round(state.zoom * 100)}%</span>
          <IconButton label="Zoom in (+)" disabled={state.zoom >= ZOOM_MAX} onClick={() => onChange({ zoom: clampZoom(state.zoom + ZOOM_STEP) })}>
            <ZoomIn className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Fit to width" onClick={() => onChange({ zoom: 1 })}>
            <Maximize2 className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Rotate clockwise" onClick={() => onChange({ rotation: nextRotation(state.rotation) })}>
            <RotateCw className="size-4" aria-hidden />
          </IconButton>
        </div>
      </div>

      {pageCount > 1 && (
        <div className="flex gap-1.5 overflow-x-auto border-b border-line bg-surface px-3 py-1.5" role="group" aria-label="Pages">
          {submission.pages.map((p, i) => {
            const marked = markedPages.includes(p.page);
            const active = ref?.page === p.page;
            return (
              <button
                key={p.page}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={`Page ${i + 1}${marked ? ', contains this answer' : ''}`}
                onClick={() => onChange({ page: p.page })}
                className={clsx(
                  'relative h-7 min-w-8 shrink-0 rounded-md border px-2 text-xs font-medium tabular-nums transition-colors',
                  active ? 'border-accent bg-accent-soft text-accent' : 'border-line text-fg-muted hover:bg-sunken',
                )}
              >
                {i + 1}
                {marked && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent" />}
              </button>
            );
          })}
        </div>
      )}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto p-4">
        {!ref || !file ? (
          <p className="py-16 text-center text-sm text-fg-muted">No pages are available for this paper yet.</p>
        ) : (
          <div className="relative mx-auto shadow-md" style={{ width: frame.width, height: frame.height }}>
            <div
              className="absolute bg-white"
              style={{
                left: frame.offsetLeft,
                top: frame.offsetTop,
                width: pageWidth,
                height: pageHeight,
                transform: `rotate(${state.rotation}deg)`,
                transformOrigin: 'center center',
              }}
            >
              {file.mimeType === 'application/pdf' ? (
                <Document
                  key={url}
                  file={pdfSource}
                  loading={<Skeleton className="size-full rounded-none" />}
                  error={<p className="p-6 text-center text-sm text-danger">The PDF could not be displayed.</p>}
                >
                  <Page
                    pageNumber={ref.pageInFile}
                    width={pageWidth}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                    onLoadSuccess={(p) => setAspect(p.originalHeight / p.originalWidth)}
                  />
                </Document>
              ) : (
                <img
                  src={url}
                  alt={`Page ${currentIndex + 1} of the answer sheet`}
                  draggable={false}
                  className="block size-full"
                  onLoad={(e) => setAspect(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
                />
              )}
              {pageRegions.map((r, i) => (
                <div
                  key={i}
                  ref={i === 0 ? firstRegionRef : undefined}
                  data-testid="answer-region"
                  aria-hidden
                  data-low-confidence={r.low ? 'true' : undefined}
                  className={clsx(
                    'pointer-events-none absolute rounded-sm border-2',
                    r.low ? 'border-warn bg-warn-soft/50' : 'border-accent bg-[var(--highlight)]',
                  )}
                  style={boxToStyle(r.box)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
