import { BarChart3, Info } from 'lucide-react';
import type { AgreementStats } from '@gradewise/shared';
import { ErrorPanel, SectionTitle, StatCard } from '@/components/layout/common';
import { Card, CardBody } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { LEVEL_LABELS, formatDuration, formatShare } from '@/lib/format';
import { useInsights } from '@/lib/queries';

/** Below this many decisions the percentages are too noisy to read much into. */
const SMALL_SAMPLE = 10;

const mae = (v: number | null): string => (v === null ? '—' : `${v.toFixed(2)} marks`);

function ShareBar({ value, label }: { value: number | null; label: string }) {
  const pct = value === null ? 0 : Math.min(100, Math.max(0, value * 100));
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-sunken sm:w-32" role="img" aria-label={`${label}: ${formatShare(value)}`}>
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-right text-sm tabular-nums text-fg">{formatShare(value)}</span>
    </div>
  );
}

function BreakdownTable({ title, rows }: { title: string; rows: { key: string; label: string; stats: AgreementStats }[] }) {
  return (
    <Card className="overflow-x-auto">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-fg-muted">No data yet.</p>
      ) : (
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead>
            <tr className="text-xs text-fg-subtle uppercase">
              <th scope="col" className="px-4 py-2 font-medium">Group</th>
              <th scope="col" className="px-3 py-2 font-medium">n</th>
              <th scope="col" className="px-3 py-2 font-medium">Exact agreement</th>
              <th scope="col" className="px-3 py-2 font-medium">Mean abs. error</th>
              <th scope="col" className="px-3 py-2 font-medium">Changed by teacher</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-line">
                <th scope="row" className="px-4 py-2 text-left font-medium text-fg">{r.label}</th>
                <td className="px-3 py-2 tabular-nums text-fg-muted">{r.stats.n}</td>
                {r.stats.n === 0 ? (
                  <td colSpan={3} className="px-3 py-2 text-fg-subtle">No decisions yet</td>
                ) : (
                  <>
                    <td className="px-3 py-2"><ShareBar value={r.stats.exactAgreement} label={`${r.label} exact agreement`} /></td>
                    <td className="px-3 py-2 tabular-nums text-fg">{mae(r.stats.meanAbsoluteError)}</td>
                    <td className="px-3 py-2 tabular-nums text-fg">{formatShare(r.stats.overrideRate)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function StackedBar({ parts }: { parts: { label: string; value: number; cls: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-sunken" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {total > 0 &&
          parts.map((p) => (p.value > 0 ? <div key={p.label} className={p.cls} style={{ width: `${(p.value / total) * 100}%` }} /> : null))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5 text-fg-muted">
            <span aria-hidden className={`size-2.5 rounded-sm ${p.cls}`} />
            {p.label} <span className="tabular-nums font-medium text-fg">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InsightsTab({ assessmentId }: { assessmentId: string }) {
  const q = useInsights(assessmentId);
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;

  const d = q.data;
  const { overall } = d;
  const quoteRate = d.evidence.quotes > 0 ? d.evidence.verified / d.evidence.quotes : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2 rounded-lg border border-line bg-sunken/60 p-3 text-sm text-fg-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          Measured from the decisions you have recorded: each AI suggestion compared with the marks you finally gave. Nothing here is estimated, and a disagreement is not automatically an
          AI mistake.
        </p>
      </div>

      {overall.n === 0 ? (
        <EmptyState
          icon={<BarChart3 className="size-6" aria-hidden />}
          title="Not enough decisions yet"
          description="Agreement is calculated once you have approved, edited or rejected suggestions. Decide a few questions in the review workspace and come back."
        />
      ) : (
        <>
          {overall.n < SMALL_SAMPLE && (
            <p role="status" className="rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn">
              Small sample (n = {overall.n}). Treat these figures as indicative only.
            </p>
          )}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <StatCard label="Decisions compared" value={overall.n} hint="n" />
            <StatCard label="Mean absolute error" value={overall.meanAbsoluteError === null ? '—' : overall.meanAbsoluteError.toFixed(2)} hint={`marks, n = ${overall.n}`} />
            <StatCard label="Exact agreement" value={formatShare(overall.exactAgreement)} hint={`n = ${overall.n}`} tone="accent" />
            <StatCard label="Within one mark" value={formatShare(overall.withinOneMark)} hint={`n = ${overall.n}`} />
            <StatCard label="Changed by teacher" value={formatShare(overall.overrideRate)} hint={`edited or rejected, n = ${overall.n}`} />
          </div>

          <BreakdownTable
            title="By review level"
            rows={d.byReviewLevel.map((r) => ({ key: r.level, label: LEVEL_LABELS[r.level], stats: r }))}
          />
          <BreakdownTable title="By question" rows={d.byQuestion.map((r) => ({ key: r.questionId, label: `Question ${r.label}`, stats: r }))} />
          <BreakdownTable title="By review reason" rows={d.byReason.map((r) => ({ key: r.code, label: r.label, stats: r }))} />
        </>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardBody>
            <SectionTitle>Decisions</SectionTitle>
            <StackedBar
              parts={[
                { label: 'Approved', value: d.decisions.approved, cls: 'bg-ok' },
                { label: 'Edited', value: d.decisions.edited, cls: 'bg-accent' },
                { label: 'Rejected', value: d.decisions.rejected, cls: 'bg-danger' },
                { label: 'Pending', value: d.decisions.pending, cls: 'bg-line-strong' },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <SectionTitle>How suggestions were routed</SectionTitle>
            <StackedBar
              parts={[
                { label: LEVEL_LABELS.required, value: d.routing.required, cls: 'bg-danger' },
                { label: LEVEL_LABELS.recommended, value: d.routing.recommended, cls: 'bg-warn' },
                { label: LEVEL_LABELS.routine, value: d.routing.routine, cls: 'bg-line-strong' },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <SectionTitle>Evidence quotes</SectionTitle>
            <p className="text-2xl font-semibold tabular-nums text-fg">{formatShare(quoteRate)}</p>
            <p className="mt-1 text-sm text-fg-muted tabular-nums">
              {d.evidence.verified} of {d.evidence.quotes} quotes found in the student's answer (n = {d.evidence.quotes}).
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <SectionTitle>Processing</SectionTitle>
            <dl className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <dt className="text-fg-muted">Papers</dt>
                <dd className="text-2xl font-semibold tabular-nums text-fg">{d.processing.submissions}</dd>
              </div>
              <div>
                <dt className="text-fg-muted">Failed</dt>
                <dd className="text-2xl font-semibold tabular-nums text-fg">{d.processing.failed}</dd>
              </div>
              <div>
                <dt className="text-fg-muted">Avg per paper</dt>
                <dd className="text-2xl font-semibold tabular-nums text-fg">{formatDuration(d.processing.averageSecondsPerSubmission)}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
