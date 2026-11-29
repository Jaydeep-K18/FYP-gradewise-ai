import { GraduationCap, PenLine, ScanLine, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { ZodType } from 'zod';
import { LoginInputSchema, RegisterInputSchema } from '@gradewise/shared';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { ApiRequestError, validationIssues } from '@/lib/api';
import { useHealth } from '@/lib/queries';
import { DotBackground } from '@/components/layout/DotBackground';

const PILLARS = [
  { icon: PenLine, title: 'Reads handwriting with its own model', text: 'A handwriting recogniser fine-tuned for student scripts, with every line traceable to the scan.' },
  { icon: ScanLine, title: 'Shows what it is unsure about', text: 'Uncertain lines and answers are flagged and routed to you, never hidden.' },
  { icon: ShieldCheck, title: 'You approve every mark', text: 'Rubric-based suggestions with quoted evidence. Only teacher-approved marks are final.' },
];

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  const health = useHealth();
  return (
    <div className="isolate grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <DotBackground />
      <aside className="relative hidden overflow-hidden border-r border-line bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -left-40 size-[32rem] rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 65%)' }}
        />
        <div className="relative flex items-center gap-2.5">
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-on shadow-sm">
            <GraduationCap className="size-6" aria-hidden />
          </span>
          <span className="text-xl font-semibold tracking-tight text-fg">GradeWise AI</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight text-fg">
            Mark handwritten answer sheets faster, without giving up control.
          </h2>
          <ul className="mt-10 space-y-6">
            {PILLARS.map(({ icon: Icon, title: t, text }) => (
              <li key={t} className="flex gap-4">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-fg">{t}</span>
                  <span className="mt-0.5 block text-sm text-fg-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-fg-subtle">Final-year engineering project · human-in-the-loop grading</p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-10">
        <div className="mb-8 flex items-center gap-2.5 lg:hidden">
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-on">
            <GraduationCap className="size-6" aria-hidden />
          </span>
          <span className="text-xl font-semibold tracking-tight text-fg">GradeWise AI</span>
        </div>
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          <p className="mt-1 mb-8 text-sm text-fg-muted">{subtitle}</p>
          {children}
          <p className="mt-6 text-sm text-fg-muted">{footer}</p>
        </div>
        {health.data?.aiIsMock && (
          <p className="mt-6 max-w-sm text-center text-xs text-warn">The server is running mock AI. Suggestions will be placeholder data.</p>
        )}
      </main>
    </div>
  );
}

type Errors = Record<string, string>;

/** Validate with the shared schema; returns field errors keyed by field name. */
function validate<T>(schema: ZodType<T>, values: unknown): { data: T | null; errors: Errors } {
  const res = schema.safeParse(values);
  if (res.success) return { data: res.data, errors: {} };
  const errors: Errors = {};
  for (const issue of res.error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!(key in errors)) errors[key] = issue.message;
  }
  return { data: null, errors };
}

function useRedirectTarget(): string {
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from;
  return from && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

function serverErrors(err: unknown): Errors {
  const out: Errors = {};
  for (const i of validationIssues(err)) if (!(i.path in out)) out[i.path] = i.message;
  if (Object.keys(out).length === 0) out.form = err instanceof Error ? err.message : 'Something went wrong';
  return out;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const target = useRedirectTarget();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const { data, errors: errs } = validate(LoginInputSchema, values);
    setErrors(errs);
    if (!data) return;
    setBusy(true);
    try {
      await login(data);
      navigate(target, { replace: true });
    } catch (err) {
      setErrors(err instanceof ApiRequestError && err.status === 401 ? { form: 'Email or password is incorrect.' } : serverErrors(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Review AI suggestions and approve final marks."
      footer={
        <>
          New here?{' '}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
        {errors.form && (
          <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          error={errors.email}
          onChange={(e) => setValues({ ...values, email: e.target.value })}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          error={errors.password}
          onChange={(e) => setValues({ ...values, password: e.target.value })}
        />
        <Button type="submit" variant="primary" className="w-full" loading={busy}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const { data, errors: errs } = validate(RegisterInputSchema, values);
    setErrors(errs);
    if (!data) return;
    setBusy(true);
    try {
      await register(data);
      navigate('/', { replace: true });
    } catch (err) {
      setErrors(err instanceof ApiRequestError && err.status === 409 ? { email: 'An account with this email already exists.' } : serverErrors(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up GradeWise AI for your classes."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
        {errors.form && (
          <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input
          label="Full name"
          autoComplete="name"
          value={values.name}
          error={errors.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
        />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          error={errors.email}
          onChange={(e) => setValues({ ...values, email: e.target.value })}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          value={values.password}
          error={errors.password}
          onChange={(e) => setValues({ ...values, password: e.target.value })}
        />
        <Button type="submit" variant="primary" className="w-full" loading={busy}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
