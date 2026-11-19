import { ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import { ErrorPanel, PageContainer, PageHeader } from '@/components/layout/common';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { LevelFilter } from '@/components/workspace/LevelFilter';
import type { LevelFilterValue } from '@/components/workspace/LevelFilter';
import { QueueList } from '@/components/workspace/QueueList';
import { useGlobalReviewQueue } from '@/lib/queries';

/** Pending suggestions across every assessment, most urgent first. */
export function ReviewInboxPage() {
  const q = useGlobalReviewQueue();
  const [level, setLevel] = useState<LevelFilterValue>('all');

  return (
    <PageContainer>
      <PageHeader
        title="Review queue"
        description="Every suggestion below is waiting for your decision. Required items come first."
      />
      {q.isPending && <Skeleton className="h-64" />}
      {q.isError && <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />}
      {q.data &&
        (q.data.items.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="size-6" aria-hidden />}
            title="You are all caught up"
            description="No suggestions are waiting for review. New ones appear here once uploaded papers have been processed."
          />
        ) : (
          <>
            <LevelFilter counts={q.data.counts} value={level} onChange={setLevel} />
            <QueueList items={level === 'all' ? q.data.items : q.data.items.filter((i) => i.level === level)} showAssessment />
            {q.data.items.length >= 200 && (
              <p className="mt-3 text-xs text-fg-subtle">Showing the 200 most urgent items.</p>
            )}
          </>
        ))}
    </PageContainer>
  );
}
