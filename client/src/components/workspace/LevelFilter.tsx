import { clsx } from 'clsx';
import type { ReviewLevel } from '@gradewise/shared';
import { levelIcon } from '@/components/domain/badges';
import { LEVEL_LABELS } from '@/lib/format';

export type LevelFilterValue = ReviewLevel | 'all';

const ORDER: ReviewLevel[] = ['required', 'recommended', 'routine'];

export function LevelFilter({
  counts,
  value,
  onChange,
}: {
  counts: Record<ReviewLevel, number>;
  value: LevelFilterValue;
  onChange: (v: LevelFilterValue) => void;
}) {
  const total = counts.required + counts.recommended + counts.routine;
  const options: { id: LevelFilterValue; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: total },
    ...ORDER.map((l) => ({ id: l, label: LEVEL_LABELS[l], count: counts[l] })),
  ];
  return (
    <div role="group" aria-label="Filter by review level" className="mb-4 flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
            value === o.id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-fg-muted hover:bg-sunken',
          )}
        >
          {o.id !== 'all' && levelIcon(o.id)}
          {o.label}
          <span className="tabular-nums text-fg-subtle">{o.count}</span>
        </button>
      ))}
    </div>
  );
}
