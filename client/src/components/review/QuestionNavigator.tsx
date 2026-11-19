import { clsx } from 'clsx';
import { Ban, CircleCheck, Pencil, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { Evaluation } from '@gradewise/shared';
import { DECISION_LABELS, LEVEL_LABELS } from '@/lib/format';

function statusIcon(ev: Evaluation) {
  const cls = 'size-3.5';
  switch (ev.decision.status) {
    case 'approved':
      return <CircleCheck className={clsx(cls, 'text-ok')} aria-hidden />;
    case 'edited':
      return <Pencil className={clsx(cls, 'text-accent')} aria-hidden />;
    case 'rejected':
      return <Ban className={clsx(cls, 'text-danger')} aria-hidden />;
    case 'pending':
      if (ev.review.level === 'required') return <ShieldAlert className={clsx(cls, 'text-danger')} aria-hidden />;
      if (ev.review.level === 'recommended') return <TriangleAlert className={clsx(cls, 'text-warn')} aria-hidden />;
      return <span aria-hidden className="size-2 rounded-full border-2 border-fg-subtle" />;
  }
}

export function QuestionNavigator({
  evaluations,
  selectedId,
  onSelect,
}: {
  evaluations: Evaluation[];
  selectedId: string | undefined;
  onSelect: (questionId: string) => void;
}) {
  return (
    <nav aria-label="Questions" className="border-b border-line px-4 py-2.5">
      <ul className="flex flex-wrap gap-1.5">
        {evaluations.map((ev) => {
          const selected = ev.questionId === selectedId;
          const status = ev.decision.status === 'pending' ? `${LEVEL_LABELS[ev.review.level]} review` : DECISION_LABELS[ev.decision.status];
          return (
            <li key={ev.id}>
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(ev.questionId)}
                className={clsx(
                  'inline-flex h-8 min-w-12 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium tabular-nums transition-colors',
                  selected ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-fg-muted hover:bg-sunken',
                )}
              >
                Q{ev.questionLabel}
                {statusIcon(ev)}
                <span className="sr-only">, {status}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
