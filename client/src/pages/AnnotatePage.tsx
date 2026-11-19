import type { HtrLine, HtrLineFlag, HtrLineStatus } from '@gradewise/shared';
import { clsx } from 'clsx';
import { Ban, Check, ChevronLeft, ChevronRight, EyeOff, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ErrorPanel, PageContainer } from '@/components/layout/common';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { errorMessage } from '@/lib/api';
import { htrLineImageUrl, htrPageImageUrl, useHtrDocument, useUpdateHtrLine } from '@/lib/htrQueries';
import { toast } from '@/lib/toastStore';

const STATUS: Record<HtrLineStatus, { label: string; tone: BadgeTone; stroke: string; fill: string }> = {
  pending: { label: 'To verify', tone: 'accent', stroke: 'var(--color-accent)', fill: 'transparent' },
  approved: { label: 'Approved', tone: 'ok', stroke: 'var(--color-ok)', fill: 'color-mix(in srgb, var(--color-ok) 14%, transparent)' },
  unreadable: { label: 'Unreadable', tone: 'warn', stroke: 'var(--color-warn)', fill: 'color-mix(in srgb, var(--color-warn) 16%, transparent)' },
  rejected: { label: 'Rejected', tone: 'danger', stroke: 'var(--color-danger)', fill: 'color-mix(in srgb, var(--color-danger) 12%, transparent)' },
};

const FLAGS: { id: HtrLineFlag; label: string; hint: string }[] = [
  { id: 'struck', label: 'Struck-through text left out', hint: 'Crossed-out words are not transcribed.' },
  { id: 'math', label: 'Mostly formula / symbols', hint: 'Kept, but reported separately.' },
  { id: 'partial', label: 'Box cuts the line', hint: 'Transcribe only what is visible in the crop.' },
  { id: 'pii', label: 'Contains a name / roll number', hint: 'Never exported to training data.' },
];

const SEG_FLAG_LABELS: Record<string, string> = {
  no_detector_support: 'found from ink only',
  strong_slant: 'strongly slanted',
  faint: 'faint — possible bleed-through',
};

const SKIP_KEY = 'gw.annotate.skipFaint';
function readSkip(): boolean {
  try {
    return localStorage.getItem(SKIP_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Geometric-mean token probability of the draft. Uncalibrated: a ranking hint, not a probability. */
const draftScore = (l: HtrLine) => (l.draft ? Math.exp(l.draft.meanLogprob) : null);

function PageView({
  docId,
  page,
  width,
  height,
  lines,
  currentId,
  onSelect,
}: {
  docId: string;
  page: number;
  width: number;
  height: number;
  lines: HtrLine[];
  currentId: string | null;
  onSelect: (id: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const current = lines.find((l) => l.lineId === currentId);

  // Keep the selected line in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !current) return;
    const scale = (el.clientWidth * zoom) / width;
    const y = current.box[1] * scale;
    const h = current.box[3] * scale;
    if (y < el.scrollTop + 40 || y + h > el.scrollTop + el.clientHeight - 40) {
      el.scrollTo({ top: Math.max(0, y - el.clientHeight / 3), behavior: 'smooth' });
    }
  }, [current, zoom, width]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-end gap-1 border-b border-line bg-surface px-3 py-1.5">
        <span className="mr-auto text-xs text-fg-subtle">Click a box to open that line</span>
        <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1}>
          <ZoomOut className="size-4" aria-hidden />
        </Button>
        <span className="w-10 text-center text-xs tabular-nums text-fg-muted">{Math.round(zoom * 100)}%</span>
        <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.5))} disabled={zoom >= 3}>
          <ZoomIn className="size-4" aria-hidden />
        </Button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-sunken p-3">
        <div className="relative mx-auto bg-white shadow-sm" style={{ width: `${zoom * 100}%`, aspectRatio: `${width} / ${height}` }}>
          <img src={htrPageImageUrl(docId, page)} alt={`Page ${page}`} className="absolute inset-0 h-full w-full select-none" draggable={false} />
          <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 h-full w-full" aria-hidden>
            {lines.map((l) => {
              const s = STATUS[l.status];
              const active = l.lineId === currentId;
              return (
                <rect
                  key={l.lineId}
                  x={l.box[0]}
                  y={l.box[1]}
                  width={l.box[2]}
                  height={l.box[3]}
                  rx={6}
                  fill={active ? 'color-mix(in srgb, var(--color-accent) 12%, transparent)' : s.fill}
                  stroke={active ? 'var(--color-accent)' : s.stroke}
                  strokeWidth={active ? 7 : 3}
                  strokeOpacity={active ? 1 : 0.55}
                  className="cursor-pointer"
                  onClick={() => onSelect(l.lineId)}
                />
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

export function AnnotatePage() {
  const { docId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const doc = useHtrDocument(docId);
  const update = useUpdateHtrLine(docId);
  const lines = useMemo(() => doc.data?.pages.flatMap((p) => p.lines) ?? [], [doc.data]);
  const requested = params.get('line');
  const [skipFaint, setSkipFaint] = useState(readSkip);
  const isNextCandidate = useCallback((l: HtrLine) => l.status === 'pending' && !(skipFaint && l.segFlags.includes('faint')), [skipFaint]);
  const currentId = requested && lines.some((l) => l.lineId === requested) ? requested : (lines.find(isNextCandidate) ?? lines[0])?.lineId ?? null;
  const idx = lines.findIndex((l) => l.lineId === currentId);
  const line = idx >= 0 ? lines[idx]! : null;
  const page = doc.data?.pages.find((p) => p.page === line?.page);

  const [text, setText] = useState('');
  const [flags, setFlags] = useState<HtrLineFlag[]>([]);
  const [lineZoom, setLineZoom] = useState(false);
  const [session, setSession] = useState({ approved: 0, edits: 0 });
  const input = useRef<HTMLTextAreaElement>(null);

  // Load the line's saved transcription, or the model draft, whenever the selection changes.
  useEffect(() => {
    if (!line) return;
    setText(line.transcription ?? line.draft?.text ?? '');
    setFlags(line.flags);
    input.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the selected line changes
  }, [line?.lineId]);

  const select = useCallback((id: string) => setParams({ line: id }, { replace: true }), [setParams]);
  const go = useCallback(
    (delta: number) => {
      const next = lines[idx + delta];
      if (next) select(next.lineId);
    },
    [idx, lines, select],
  );

  const save = useCallback(
    (status: HtrLineStatus) => {
      if (!line || update.isPending) return;
      if (status === 'approved' && !text.trim()) {
        toast.error('Type the text first', 'Use “Unreadable” if the line cannot be read.');
        return;
      }
      update.mutate(
        { lineId: line.lineId, input: { status, transcription: text, flags } },
        {
          onSuccess: ({ line: saved }) => {
            if (status === 'approved') setSession((s) => ({ approved: s.approved + 1, edits: s.edits + (saved.draftEdits ?? 0) }));
            if (status === 'pending') return;
            // Move to the next line still to verify (after this one, then from the start).
            const after = [...lines.slice(idx + 1), ...lines.slice(0, idx)].find((l) => isNextCandidate(l) && l.lineId !== line.lineId);
            if (after) select(after.lineId);
            else toast.success('Every line in this document is verified');
          },
          onError: (e) => toast.error('Not saved', errorMessage(e)),
        },
      );
    },
    [flags, idx, isNextCandidate, line, lines, select, text, update],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'arrowright') go(1);
      else if (k === 'arrowleft') go(-1);
      else if (k === 'u') save('unreadable');
      else if (k === 'r') save('rejected');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, save]);

  if (doc.isPending) return <PageSkeleton />;
  if (doc.isError) {
    return (
      <PageContainer>
        <ErrorPanel error={doc.error} onRetry={() => void doc.refetch()} />
      </PageContainer>
    );
  }
  const { document: summary, pages } = doc.data;
  const c = summary.counts;
  const totalLines = c.pending + c.approved + c.rejected + c.unreadable;
  const score = line ? draftScore(line) : null;
  const changed = line?.draft ? text.trim() !== line.draft.text : false;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-3">
        <Link to="/handwriting" className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
          <ChevronLeft className="size-4" aria-hidden /> Dataset
        </Link>
        <h1 className="text-base font-semibold text-fg">
          <span className="font-mono">{summary.docId}</span> <span className="font-normal text-fg-muted">· writer {summary.writerId}</span>
        </h1>
        <label className="flex items-center gap-2 text-sm text-fg-muted">
          Page
          <select
            className="h-8 rounded-md border border-line-strong bg-surface px-2 text-sm text-fg"
            value={line?.page ?? ''}
            onChange={(e) => {
              const p = pages.find((x) => x.page === Number(e.target.value));
              const first = p?.lines.find((l) => l.status === 'pending') ?? p?.lines[0];
              if (first) select(first.lineId);
            }}
          >
            {pages.map((p) => (
              <option key={p.page} value={p.page}>
                {p.page} ({p.lines.filter((l) => l.status !== 'pending').length}/{p.lines.length})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-muted" title="Lines much fainter than the rest of their page are usually ink showing through from the other side. Skipped lines stay unverified and never enter training.">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-accent)]"
            checked={skipFaint}
            onChange={(e) => {
              setSkipFaint(e.target.checked);
              try {
                localStorage.setItem(SKIP_KEY, e.target.checked ? '1' : '0');
              } catch {
                /* per-viewer convenience only */
              }
            }}
          />
          Skip faint lines
        </label>
        <div className="ml-auto flex items-center gap-3 text-sm text-fg-muted tabular-nums">
          <span>
            {totalLines - c.pending} / {totalLines} verified
          </span>
          {session.approved > 0 && (
            <span className="hidden md:inline">
              This session: {session.approved} approved, {(session.edits / session.approved).toFixed(1)} edits per line
            </span>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,45%)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_30rem] lg:grid-rows-1">
        {page && (
          <PageView docId={docId} page={page.page} width={page.width} height={page.height} lines={page.lines} currentId={currentId} onSelect={select} />
        )}

        <aside className="min-h-0 overflow-y-auto border-t border-line bg-surface p-4 lg:border-t-0 lg:border-l">
          {!line ? (
            <p className="text-sm text-fg-muted">This document has no lines.</p>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-fg">
                  Line {line.index} · page {line.page}
                </span>
                <Badge tone={STATUS[line.status].tone}>{STATUS[line.status].label}</Badge>
                {line.segFlags.map((f) => (
                  <Badge key={f} tone="neutral">
                    {SEG_FLAG_LABELS[f] ?? f}
                  </Badge>
                ))}
                <span className="ml-auto text-xs text-fg-subtle tabular-nums">
                  {idx + 1} / {lines.length}
                </span>
              </div>

              <figure>
                <div className={clsx('rounded-md border border-line bg-white p-2', lineZoom ? 'overflow-x-auto' : 'overflow-hidden')}>
                  <img
                    src={htrLineImageUrl(line.lineId)}
                    alt="Handwritten line to transcribe"
                    className={clsx('block select-none', lineZoom ? 'h-28 w-auto max-w-none' : 'max-h-28 w-full object-contain object-left')}
                    draggable={false}
                  />
                </div>
                <figcaption className="mt-1 flex justify-between text-xs text-fg-subtle">
                  <span>Exactly what the recogniser will see</span>
                  <button type="button" className="text-accent hover:underline" onClick={() => setLineZoom((z) => !z)}>
                    {lineZoom ? 'Fit' : 'Enlarge'}
                  </button>
                </figcaption>
              </figure>

              {line.draft && (
                <div className="rounded-md border border-line bg-sunken/60 p-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs text-fg-subtle">
                    <span className="truncate" title={line.draft.model}>
                      Model draft · {line.draft.model}
                    </span>
                    {score !== null && <span className="shrink-0 tabular-nums" title="Geometric-mean token probability. Not calibrated.">score {score.toFixed(2)}</span>}
                  </div>
                  <p className="font-mono text-sm break-words text-fg-muted">{line.draft.text || '∅ (empty)'}</p>
                </div>
              )}

              <div>
                <label htmlFor="transcription" className="mb-1 flex items-center justify-between text-sm font-medium text-fg">
                  Transcription
                  {changed && <span className="text-xs font-normal text-accent">edited from draft</span>}
                </label>
                <textarea
                  id="transcription"
                  ref={input}
                  rows={3}
                  value={text}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      save('approved');
                    }
                  }}
                  className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-[15px] text-fg focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none"
                />
                <div className="mt-1 flex gap-3 text-xs">
                  {line.draft && (
                    <button type="button" className="text-accent hover:underline" onClick={() => setText(line.draft?.text ?? '')}>
                      Restore draft
                    </button>
                  )}
                  <button type="button" className="text-accent hover:underline" onClick={() => setText('')}>
                    Clear
                  </button>
                </div>
              </div>

              <fieldset className="grid gap-1.5">
                <legend className="mb-1 text-sm font-medium text-fg">Flags</legend>
                {FLAGS.map((f) => (
                  <label key={f.id} className="flex items-start gap-2 text-sm text-fg" title={f.hint}>
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[var(--color-accent)]"
                      checked={flags.includes(f.id)}
                      onChange={(e) => setFlags((cur) => (e.target.checked ? [...cur, f.id] : cur.filter((x) => x !== f.id)))}
                    />
                    <span>
                      {f.label} <span className="text-xs text-fg-subtle">— {f.hint}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" className="col-span-2" icon={<Check className="size-4" aria-hidden />} loading={update.isPending} onClick={() => save('approved')}>
                  Approve <kbd className="ml-1 rounded bg-white/20 px-1 text-xs">Enter</kbd>
                </Button>
                <Button icon={<EyeOff className="size-4" aria-hidden />} onClick={() => save('unreadable')} disabled={update.isPending}>
                  Unreadable <kbd className="text-xs text-fg-subtle">Alt+U</kbd>
                </Button>
                <Button variant="danger-ghost" icon={<Ban className="size-4" aria-hidden />} onClick={() => save('rejected')} disabled={update.isPending}>
                  Not a text line <kbd className="text-xs">Alt+R</kbd>
                </Button>
                <Button variant="ghost" icon={<ChevronLeft className="size-4" aria-hidden />} onClick={() => go(-1)} disabled={idx <= 0}>
                  Previous
                </Button>
                <Button variant="ghost" onClick={() => go(1)} disabled={idx >= lines.length - 1}>
                  Next <ChevronRight className="size-4" aria-hidden />
                </Button>
                {line.status !== 'pending' && (
                  <Button variant="ghost" className="col-span-2" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => save('pending')} disabled={update.isPending}>
                    Undo decision
                  </Button>
                )}
              </div>

              {line.verifiedByName && (
                <p className="text-xs text-fg-subtle">
                  {STATUS[line.status].label} by {line.verifiedByName}
                  {line.draftEdits !== null && ` · ${line.draftEdits} character edits from the draft`}
                </p>
              )}

              <details className="rounded-md border border-line p-3 text-sm text-fg-muted">
                <summary className="cursor-pointer font-medium text-fg">Annotation rules</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>Type exactly what is written. Keep spelling mistakes, abbreviations, capitals and punctuation as written. Never correct.</li>
                  <li>The draft comes from a model and is often wrong. Check every word against the image.</li>
                  <li>Leave out crossed-out words and tick “Struck-through”.</li>
                  <li>Write formulas in plain text, e.g. x^2 + y = 3, and tick “Mostly formula” if that is most of the line.</li>
                  <li>Unreadable: you cannot read the line with confidence. Do not guess.</li>
                  <li>Not a text line: two lines merged, a drawing, printed text, a page edge, or an empty box.</li>
                  <li>Names, roll numbers or other identifiers: tick “Contains a name”. Such lines never leave this machine.</li>
                </ul>
              </details>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
