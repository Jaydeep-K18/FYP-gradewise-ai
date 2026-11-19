import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { REVIEW_REASON_LABELS } from '@gradewise/shared';
import type { ReviewQueueItem } from '@gradewise/shared';
import { ReviewLevelBadge } from '@/components/domain/badges';
import { Badge } from '@/components/ui/Badge';
import { formatMarks, studentLabel } from '@/lib/format';

export function reviewLink(item: Pick<ReviewQueueItem, 'assessmentId' | 'submissionId' | 'questionId'>): string {
  return `/assessments/${item.assessmentId}/review/${item.submissionId}?q=${item.questionId}`;
}

export function QueueList({ items, showAssessment = false }: { items: ReviewQueueItem[]; showAssessment?: boolean }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {items.map((item) => {
        const reasons = item.reasonCodes.map((c) => REVIEW_REASON_LABELS[c]);
        return (
          <li key={item.evaluationId}>
            <Link
              to={reviewLink(item)}
              className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-sunken/60 focus-visible:bg-sunken/60"
            >
              <div className="w-28 shrink-0">
                <ReviewLevelBadge level={item.level} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">
                  {studentLabel(item.studentName, item.studentId)}
                  <span className="mx-2 text-fg-subtle">·</span>
                  <span className="text-fg-muted">Question {item.questionLabel}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {showAssessment && <span className="mr-1 text-xs text-fg-subtle">{item.assessmentTitle}</span>}
                  {reasons.slice(0, 2).map((r) => (
                    <Badge key={r}>{r}</Badge>
                  ))}
                  {reasons.length > 2 && <span className="text-xs text-fg-subtle">+{reasons.length - 2} more</span>}
                  {reasons.length === 0 && <span className="text-xs text-fg-subtle">No uncertainty flags</span>}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs text-fg-subtle">Suggested</p>
                <p className="text-sm font-semibold text-fg tabular-nums">
                  {formatMarks(item.suggestedMarks)} <span className="font-normal text-fg-subtle">/ {formatMarks(item.maxMarks)}</span>
                </p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
