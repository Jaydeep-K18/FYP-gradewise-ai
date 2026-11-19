import { Download, FileSpreadsheet } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Assessment, ResultQuestion, ResultRow } from '@gradewise/shared';
import { ErrorPanel, StatCard } from '@/components/layout/common';
import { buttonClasses } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatMarks, formatPercent } from '@/lib/format';
import { useResults } from '@/lib/queries';

function Cell({ q }: { q: ResultQuestion | undefined }) {
  if (!q || q.decisionStatus === 'pending' || q.finalMarks === null) {
    return (
      <span className="inline-block rounded border border-dashed border-line-strong px-1.5 py-0.5 text-xs text-fg-subtle">
        Pending
      </span>
    );
  }
  return (
    <span className="tabular-nums text-fg">
      {formatMarks(q.finalMarks)}
      {q.decisionStatus !== 'approved' && <span className="ml-1 text-[10px] text-fg-subtle uppercase">{q.decisionStatus}</span>}
    </span>
  );
}

function Total({ row }: { row: ResultRow }) {
  if (row.finalTotal === null) {
    return (
      <span className="text-xs text-fg-subtle tabular-nums">
        Not final · {row.decided}/{row.questionsTotal} decided
      </span>
    );
  }
  const pct = row.maxTotal > 0 ? (row.finalTotal / row.maxTotal) * 100 : null;
  return (
    <span className="tabular-nums">
      <span className="font-semibold text-fg">{formatMarks(row.finalTotal)}</span>
      <span className="text-fg-subtle"> / {formatMarks(row.maxTotal)}</span>
      <span className="ml-2 text-fg-muted">{formatPercent(pct)}</span>
    </span>
  );
}

export function ResultsTab({ assessment }: { assessment: Assessment }) {
  const q = useResults(assessment.id);
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;

  const { rows, summary } = q.data;
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<FileSpreadsheet className="size-6" aria-hidden />}
        title="No results yet"
        description="Results appear here as papers are uploaded. A student's total is shown only after you have decided every question."
        action={
          <Link to="?tab=papers" className={buttonClasses('primary')}>
            Upload papers
          </Link>
        }
      />
    );
  }

  const hasFinal = summary.finalized > 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-fg-muted">
          Only marks you have approved are shown. Pending questions stay empty, and a total appears once every question for that student is decided.
        </p>
        <a href={`/api/assessments/${assessment.id}/results.csv`} className={buttonClasses('secondary')} download>
          <Download className="size-4" aria-hidden />
          Download CSV
        </a>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <StatCard label="Students" value={summary.students} />
        <StatCard label="Finalized" value={`${summary.finalized} / ${summary.students}`} tone="ok" />
        <StatCard label="Average" value={hasFinal ? formatMarks(summary.average) : '—'} hint={hasFinal ? `out of ${formatMarks(summary.maxTotal)}` : 'after first finalized paper'} />
        <StatCard label="Highest" value={hasFinal ? formatMarks(summary.highest) : '—'} />
        <StatCard label="Lowest" value={hasFinal ? formatMarks(summary.lowest) : '—'} />
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <caption className="sr-only">Final marks per student and question</caption>
          <thead>
            <tr className="border-b border-line text-xs text-fg-subtle uppercase">
              <th scope="col" className="sticky left-0 bg-surface px-4 py-2.5 font-medium">Student</th>
              {assessment.questions.map((qn) => (
                <th key={qn.id} scope="col" className="px-3 py-2.5 text-center font-medium">
                  Q{qn.label}
                  <span className="block text-[10px] font-normal normal-case">/ {formatMarks(qn.maxMarks)}</span>
                </th>
              ))}
              <th scope="col" className="px-4 py-2.5 font-medium">Final total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.submissionId} className="border-t border-line">
                <th scope="row" className="sticky left-0 bg-surface px-4 py-2.5 text-left font-medium text-fg">
                  <Link to={`/assessments/${assessment.id}/review/${r.submissionId}`} className="hover:text-accent hover:underline">
                    {r.studentName}
                  </Link>
                  {r.studentId && <span className="block text-xs font-normal text-fg-subtle">{r.studentId}</span>}
                </th>
                {assessment.questions.map((qn) => (
                  <td key={qn.id} className="px-3 py-2.5 text-center">
                    <Cell q={r.questions.find((x) => x.questionId === qn.id)} />
                  </td>
                ))}
                <td className="px-4 py-2.5">
                  <Total row={r} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
