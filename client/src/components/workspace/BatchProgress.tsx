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
      <ProgressBar className="mt-3" value={done} max={progress.total} label="Papers processed" tone={progress.failed > 0 ? 'warn' : 'accent'} />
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
