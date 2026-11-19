import { CheckCheck, ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import type { Assessment } from '@gradewise/shared';
import { ErrorPanel } from '@/components/layout/common';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { LevelFilter } from '@/components/workspace/LevelFilter';
import type { LevelFilterValue } from '@/components/workspace/LevelFilter';
import { QueueList } from '@/components/workspace/QueueList';
import { LEVEL_HINTS, pluralize } from '@/lib/format';
import { useBulkApprove, useReviewQueue } from '@/lib/queries';
import { toast } from '@/lib/toastStore';

export function ReviewQueueTab({ assessment }: { assessment: Assessment }) {
  const q = useReviewQueue(assessment.id, 'pending');
  const bulk = useBulkApprove(assessment.id);
  const [level, setLevel] = useState<LevelFilterValue>('all');
  const [confirm, setConfirm] = useState(false);

  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;

  const { items, counts } = q.data;
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardCheck className="size-6" aria-hidden />}
        title={assessment.stats.submissions === 0 ? 'Nothing to review yet' : 'No suggestions are waiting'}
        description={
          assessment.stats.submissions === 0
            ? 'Upload papers first. Suggestions appear here once they have been processed.'
            : 'Every processed suggestion has a decision, or papers are still being processed.'
        }
      />
    );
  }

  const shown = level === 'all' ? items : items.filter((i) => i.level === level);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-fg">{pluralize(items.length, 'suggestion')} awaiting your decision</h2>
          <p className="text-sm text-fg-muted">{level === 'all' ? 'Required items come first, then recommended, then routine.' : LEVEL_HINTS[level]}</p>
        </div>
        {counts.routine > 0 && (
          <Button icon={<CheckCheck className="size-4" aria-hidden />} onClick={() => setConfirm(true)}>
            Approve all routine suggestions ({counts.routine})
          </Button>
        )}
      </div>
      <LevelFilter counts={counts} value={level} onChange={setLevel} />
      {shown.length > 0 ? <QueueList items={shown} /> : <p className="rounded-lg border border-dashed border-line-strong py-10 text-center text-sm text-fg-muted">Nothing at this level.</p>}

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Approve all routine suggestions?"
        message={
          <>
            <p>
              This records <strong className="text-fg">your approval</strong> for {pluralize(counts.routine, 'routine suggestion')}. Their suggested marks become final marks, and each approval is logged under your name.
            </p>
            <p className="mt-2">Required and recommended items are not included. You can reopen any decision later.</p>
          </>
        }
        confirmLabel={`Approve ${counts.routine}`}
        loading={bulk.isPending}
        onConfirm={() =>
          bulk.mutate(
            {},
            {
              onSuccess: (res) => toast.success(`${pluralize(res.approved, 'suggestion')} approved`, 'Recorded as your decisions.'),
              onSettled: () => setConfirm(false),
            },
          )
        }
      />
    </div>
  );
}
