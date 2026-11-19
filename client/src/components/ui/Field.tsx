import { clsx } from 'clsx';
import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface FieldChrome {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  /** Hide the visible label but keep it for screen readers. */
  hideLabel?: boolean;
}

const control =
  'block w-full rounded-lg border bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle transition-colors focus:border-accent disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-70';

function controlClasses(error: string | undefined, extra?: string): string {
  return clsx(control, error ? 'border-danger' : 'border-line-strong', extra);
}

function Shell({
  id,
  label,
  hint,
  error,
  hideLabel,
  children,
  className,
}: FieldChrome & { id: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className={clsx('mb-1 block text-sm font-medium text-fg', hideLabel && 'sr-only')}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-fg-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id: string, hint: ReactNode, error: string | undefined): string | undefined {
  if (error) return `${id}-error`;
  return hint ? `${id}-hint` : undefined;
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldChrome {
  wrapperClassName?: string;
}

export function Input({ label, hint, error, hideLabel, wrapperClassName, className, id, ...rest }: InputProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Shell id={fid} label={label} hint={hint} error={error} hideLabel={hideLabel} className={wrapperClassName}>
      <input
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fid, hint, error)}
        className={controlClasses(error, clsx('h-10', className))}
        {...rest}
      />
    </Shell>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldChrome {
  wrapperClassName?: string;
}

export function Textarea({ label, hint, error, hideLabel, wrapperClassName, className, id, rows = 3, ...rest }: TextareaProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Shell id={fid} label={label} hint={hint} error={error} hideLabel={hideLabel} className={wrapperClassName}>
      <textarea
        id={fid}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fid, hint, error)}
        className={controlClasses(error, clsx('py-2 leading-relaxed', className))}
        {...rest}
      />
    </Shell>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldChrome {
  wrapperClassName?: string;
}

export function Select({ label, hint, error, hideLabel, wrapperClassName, className, id, children, ...rest }: SelectProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Shell id={fid} label={label} hint={hint} error={error} hideLabel={hideLabel} className={wrapperClassName}>
      <select
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fid, hint, error)}
        className={controlClasses(error, clsx('h-10 pr-8', className))}
        {...rest}
      >
        {children}
      </select>
    </Shell>
  );
}
