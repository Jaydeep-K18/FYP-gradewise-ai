import { Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AssessmentSummary } from '@gradewise/shared';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatDate, formatMarks, pluralize } from '@/lib/format';

export function AssessmentCard({ assessment: a }: { assessment: AssessmentSummary }) {
  const { stats } = a;
  return (
    <Link to={`/assessments/${a.id}`} className="block rounded-lg">
      <Card className="p-5 transition-colors hover:border-line-strong hover:bg-sunken/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-base font-semibold text-fg">
              <span className="truncate">{a.title}</span>
              {a.rubricLocked && <Lock className="size-3.5 shrink-0 text-fg-subtle" aria-label="Rubric locked" />}
            </h3>
            <p className="mt-0.5 text-sm text-fg-muted">
              {a.subject || 'No subject'} · {pluralize(a.questionCount, 'question')} · {formatMarks(a.totalMarks)} marks · created {formatDate(a.createdAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stats.evaluationsRequired > 0 && <Badge tone="danger">{stats.evaluationsRequired} required</Badge>}
            {stats.evaluationsPending > 0 && <Badge tone="warn">{pluralize(stats.evaluationsPending, 'review')} pending</Badge>}
            {stats.processing > 0 && <Badge tone="accent">{stats.processing} processing</Badge>}
            {stats.failed > 0 && <Badge tone="danger">{stats.failed} failed</Badge>}
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <ProgressBar value={stats.finalized} max={stats.submissions} label={`${a.title}: papers finalized`} tone="ok" />
          <p className="shrink-0 text-xs text-fg-muted tabular-nums">
            {stats.finalized} / {pluralize(stats.submissions, 'paper')} finalized
          </p>
        </div>
      </Card>
    </Link>
  );
}
