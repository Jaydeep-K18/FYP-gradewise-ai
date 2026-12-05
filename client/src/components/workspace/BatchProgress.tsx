import { TriangleAlert } from 'lucide-react';
import type { ProgressResponse } from '@gradewise/shared';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { STATUS_LABELS, timeAgo } from '@/lib/format';

const ORDER = ['uploaded', 'queued', 'extracting', 'grading', 'needs_review', 'finalized', 'failed'] as const;

export function BatchProgress({ progress }: { progress: ProgressResponse }) {
  if (progress.total === 0) return null;
  const done = progress.processed + progress.failed;
  const reading = progress.reading ?? [];
  // Papers being read count by the share of their pages read, so the bar moves during long papers.
  const partial = reading.reduce((n, r) => n + (r.pages > 0 ? Math.min(r.pagesRead / r.pages, 0.99) : 0), 0);
  const workerStalled = !progress.worker.online && progress.active;

  return (
    <Card className="p-5" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">{progress.active ? 'Processing papers' : 'Processing complete'}</h2>
        <p className="text-sm text-fg-muted tabular-nums">
          {progress.processed} of {progress.total} processed
          {progress.failed > 0 && <span className="text-danger"> · {progress.failed} failed</span>}
        </p>
      </div>
      <ProgressBar className="mt-3" value={done + partial} max={progress.total} label="Papers processed" tone={progress.failed > 0 ? 'warn' : 'accent'} />
      {reading.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-fg-muted" aria-label="Papers being read">
          {reading.map((r) => (
            <li key={r.submissionId} className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="truncate text-fg">{r.studentName || 'Unnamed paper'}</span>
              <span className="tabular-nums">
                {r.waiting ? 'Waiting for the handwriting reader (one paper at a time)' : `Reading handwriting: page ${Math.min(r.pagesRead + 1, r.pages)} of ${r.pages}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {ORDER.map((s) => {
          const n = progress.byStatus[s] ?? 0;
          return n > 0 ? (
            <Badge key={s} tone={s === 'failed' ? 'danger' : s === 'finalized' ? 'ok' : s === 'needs_review' ? 'warn' : 'neutral'}>
              {STATUS_LABELS[s]}: {n}
            </Badge>
          ) : null;
        })}
      </div>
      {workerStalled && (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-warn-line bg-warn-soft p-3 text-sm text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <strong className="font-semibold">The processing worker is not running.</strong> Uploaded papers will wait in the queue until it starts.
            {progress.worker.lastSeenAt ? ` Last seen ${timeAgo(progress.worker.lastSeenAt)}.` : ' It has not reported in yet.'}
          </p>
        </div>
      )}
    </Card>
  );
}
