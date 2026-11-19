import { History } from 'lucide-react';
import { ErrorPanel } from '@/components/layout/common';
import { Card, CardBody } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ActivityList } from '@/components/workspace/ActivityList';
import { useAudit } from '@/lib/queries';

export function ActivityTab({ assessmentId }: { assessmentId: string }) {
  const q = useAudit(assessmentId, 100);
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  if (q.data.events.length === 0) {
    return <EmptyState icon={<History className="size-6" aria-hidden />} title="No activity yet" description="Uploads, approvals, edits and rejections are recorded here with who did them and when." />;
  }
  return (
    <Card>
      <CardBody>
        <p className="mb-4 text-sm text-fg-muted">Audit log, newest first. Showing up to the latest 100 events.</p>
        <ActivityList events={q.data.events} />
      </CardBody>
    </Card>
  );
}
