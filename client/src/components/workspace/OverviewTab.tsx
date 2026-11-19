import { ArrowRight, CircleCheck, Download, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Assessment, AssessmentStats } from '@gradewise/shared';
import { StatCard } from '@/components/layout/common';
import { buttonClasses } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { formatMarks, pluralize } from '@/lib/format';

export interface NextStep {
  title: string;
  text: string;
  tab: 'papers' | 'review' | 'results';
  action: string;
}

/** What the teacher should do next, derived from live counters. */
export function nextStep(stats: AssessmentStats): NextStep {
  if (stats.submissions === 0) {
    return { title: 'Upload the answer sheets', text: 'Add scanned papers. Each one is read and graded in the background.', tab: 'papers', action: 'Upload papers' };
  }
  if (stats.failed > 0) {
    return { title: `${pluralize(stats.failed, 'paper')} could not be processed`, text: 'Open the Papers tab to see why and retry them.', tab: 'papers', action: 'Review failures' };
  }
  if (stats.processing > 0) {
    return { title: 'Papers are being processed', text: `${pluralize(stats.processing, 'paper')} still being read and graded. Suggestions appear as each finishes.`, tab: 'papers', action: 'Watch progress' };
  }
  if (stats.evaluationsPending > 0) {
    return {
      title: `${pluralize(stats.evaluationsPending, 'suggestion')} waiting for your decision`,
      text:
        stats.evaluationsRequired > 0
          ? `${stats.evaluationsRequired} need a teacher to look at them first. Nothing is final until you approve it.`
          : 'Nothing is final until you approve it.',
      tab: 'review',
      action: 'Start reviewing',
    };
  }
  return { title: 'Every paper is finalized', text: 'All marks are teacher-approved. Download the results as a CSV.', tab: 'results', action: 'View results' };
}

export function OverviewTab({ assessment }: { assessment: Assessment }) {
  const { stats } = assessment;
  const step = nextStep(stats);
  const done = stats.submissions > 0 && step.tab === 'results';
  const Icon = done ? CircleCheck : step.tab === 'papers' ? Upload : ArrowRight;

  return (
    <div className="space-y-6">
      <Card className="border-accent/40 bg-accent-soft/50">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on">
              <Icon className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-xs font-semibold tracking-wide text-accent uppercase">Next step</p>
              <h2 className="text-base font-semibold text-fg">{step.title}</h2>
              <p className="text-sm text-fg-muted">{step.text}</p>
            </div>
          </div>
          <Link to={`?tab=${step.tab}`} className={buttonClasses('primary')}>
            {step.tab === 'results' && <Download className="size-4" aria-hidden />}
            {step.action}
          </Link>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Papers" value={stats.submissions} />
        <StatCard label="Processing" value={stats.processing} tone={stats.processing > 0 ? 'accent' : 'default'} />
        <StatCard label="Failed" value={stats.failed} tone={stats.failed > 0 ? 'danger' : 'default'} />
        <StatCard label="Suggestions pending" value={stats.evaluationsPending} tone={stats.evaluationsPending > 0 ? 'warn' : 'default'} />
        <StatCard label="Review required" value={stats.evaluationsRequired} tone={stats.evaluationsRequired > 0 ? 'danger' : 'default'} />
        <StatCard label="Papers finalized" value={`${stats.finalized} / ${stats.submissions}`} tone="ok" />
      </div>

      <Card>
        <CardHeader title="Rubric" description="This is what the AI grades against. It is read-only here." />
        <CardBody className="space-y-5">
          {assessment.questions.map((q) => (
            <section key={q.id} aria-label={`Question ${q.label}`} className="rounded-lg border border-line p-4">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-sm font-semibold text-fg">
                  <span className="mr-2 inline-flex size-6 items-center justify-center rounded-md bg-sunken text-xs">{q.label}</span>
                  {q.text}
                </h3>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-fg">{formatMarks(q.maxMarks)} marks</span>
              </div>
              <ul className="mt-3 divide-y divide-line text-sm">
                {q.criteria.map((c) => (
                  <li key={c.id} className="flex justify-between gap-4 py-1.5">
                    <span className="text-fg-muted">{c.description}</span>
                    <span className="shrink-0 tabular-nums text-fg">{formatMarks(c.marks)}</span>
                  </li>
                ))}
              </ul>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-fg-muted hover:text-fg">Answer key</summary>
                <p className="mt-2 rounded-lg bg-sunken p-3 whitespace-pre-wrap text-fg-muted">{q.modelAnswer}</p>
                {q.gradingNotes && (
                  <p className="mt-2 text-fg-muted">
                    <span className="font-medium text-fg">Grading notes:</span> {q.gradingNotes}
                  </p>
                )}
              </details>
            </section>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
