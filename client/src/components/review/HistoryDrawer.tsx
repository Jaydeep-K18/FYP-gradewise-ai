import { ErrorPanel } from '@/components/layout/common';
import { Dialog } from '@/components/ui/Dialog';
import { Skeleton } from '@/components/ui/Skeleton';
import { ActivityList } from '@/components/workspace/ActivityList';
import { useEvaluationHistory } from '@/lib/queries';

export function HistoryDrawer({ evaluationId, open, onClose, label }: { evaluationId: string; open: boolean; onClose: () => void; label: string }) {
  const q = useEvaluationHistory(evaluationId, open);
  return (
    <Dialog side open={open} onClose={onClose} title="Decision history" description={label}>
      {q.isPending && <Skeleton className="h-40" />}
      {q.isError && <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (q.data.events.length === 0 ? <p className="text-sm text-fg-muted">No decisions have been recorded for this question yet.</p> : <ActivityList events={q.data.events} />)}
    </Dialog>
  );
}
