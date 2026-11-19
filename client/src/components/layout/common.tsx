import { clsx } from 'clsx';
import { ArrowLeft, CircleAlert, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { errorMessage } from '@/lib/api';

export function PageContainer({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={clsx('mx-auto w-full px-4 py-6 sm:px-6 lg:px-8', wide ? 'max-w-7xl' : 'max-w-6xl')}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
  back,
  meta,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  meta?: ReactNode;
}) {
  return (
    <header className="mb-6">
      {back && (
        <Link to={back.to} className="mb-2 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
          <ArrowLeft className="size-3.5" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-fg-muted">{description}</p>}
          {meta && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-fg-muted">{meta}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

type StatTone = 'default' | 'danger' | 'warn' | 'ok' | 'accent';

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  to,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: StatTone;
  to?: string;
}) {
  const color = {
    default: 'text-fg',
    danger: 'text-danger',
    warn: 'text-warn',
    ok: 'text-ok',
    accent: 'text-accent',
  }[tone];
  const body = (
    <Card className={clsx('h-full p-4', to && 'transition-colors hover:border-line-strong hover:bg-sunken/50')}>
      <p className="text-sm text-fg-muted">{label}</p>
      <p className={clsx('mt-1 text-2xl font-semibold tabular-nums', color)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
    </Card>
  );
  return to ? (
    <Link to={to} className="block rounded-lg">
      {body}
    </Link>
  ) : (
    body
  );
}

export function ErrorPanel({
  error,
  onRetry,
  title = 'We could not load this',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-lg border border-danger-line bg-danger-soft px-6 py-10 text-center">
      <CircleAlert className="mb-3 size-8 text-danger" aria-hidden />
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-fg-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button className="mt-4" icon={<RefreshCw className="size-4" aria-hidden />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold tracking-wide text-fg-muted uppercase">{children}</h2>
      {aside}
    </div>
  );
}
