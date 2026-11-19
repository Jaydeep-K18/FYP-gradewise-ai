import { clsx } from 'clsx';

export function ProgressBar({
  value,
  max,
  label,
  tone = 'accent',
  className,
}: {
  value: number;
  max: number;
  label: string;
  tone?: 'accent' | 'ok' | 'warn' | 'danger';
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const fill = { accent: 'bg-accent', ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger' }[tone];
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} of ${max}`}
      className={clsx('h-2 w-full overflow-hidden rounded-full bg-sunken', className)}
    >
      <div className={clsx('h-full rounded-full transition-[width] duration-300', fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}
