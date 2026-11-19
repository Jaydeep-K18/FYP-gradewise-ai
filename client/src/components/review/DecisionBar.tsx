import { Ban, Check, Keyboard, Pencil, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DecisionStatus, Evaluation, Question } from '@gradewise/shared';
import { DecisionBadge } from '@/components/domain/badges';
import { DecisionForm } from '@/components/review/DecisionForm';
import { shouldHandleShortcut } from '@/components/review/keyboard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { buildApprove, buildDecision, canApprove, initialDecisionState } from '@/lib/decision';
import type { DecisionBuild, DecisionErrors, DecisionFormState, DecisionMode } from '@/lib/decision';
import { formatDateTime, formatMarks } from '@/lib/format';
import { useDecideEvaluation, useReopenEvaluation } from '@/lib/queries';
import { toast } from '@/lib/toastStore';

const DONE_LABEL: Record<Exclude<DecisionStatus, 'pending'>, string> = {
  approved: 'Approved',
  edited: 'Edited',
  rejected: 'Rejected',
};

/** Sticky decision controls. Remount (key by evaluation id) when the question changes. */
export function DecisionBar({
  evaluation: ev,
  question,
  onDecided,
}: {
  evaluation: Evaluation;
  question: Question | undefined;
  onDecided: (evaluationId: string) => void;
}) {
  const decide = useDecideEvaluation();
  const reopen = useReopenEvaluation();
  const [form, setForm] = useState<DecisionFormState | null>(null);
  const [errors, setErrors] = useState<DecisionErrors>({ criteria: {} });
  const [comment, setComment] = useState('');

  const pending = ev.decision.status === 'pending';
  const approvable = canApprove(ev);

  const send = (built: DecisionBuild, verb: string): void => {
    if (!built.ok) {
      setErrors(built.errors);
      if (built.errors.direct && !form) toast.error(built.errors.direct);
      return;
    }
    decide.mutate(
      { id: ev.id, input: built.input },
      {
        onSuccess: (res) => {
          toast.success(`${verb}: Q${res.evaluation.questionLabel}`, `Final marks ${formatMarks(res.evaluation.decision.finalMarks)} / ${formatMarks(res.evaluation.maxMarks)}`);
          setForm(null);
          onDecided(res.evaluation.id);
        },
      },
    );
  };

  const approve = (): void => send(buildApprove(ev, comment), 'Approved');
  const open = (mode: DecisionMode): void => {
    setErrors({ criteria: {} });
    setForm(initialDecisionState(ev, mode));
  };
  const submitForm = (): void => {
    if (form) send(buildDecision(ev, { ...form, comment }), form.mode === 'edit' ? 'Edited' : 'Rejected');
  };

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent): void => {
      if (!shouldHandleShortcut(e) || form || decide.isPending) return;
      const k = e.key.toLowerCase();
      if (k === 'a' && approvable) {
        e.preventDefault();
        send(buildApprove(ev, comment), 'Approved');
      } else if (k === 'e') {
        e.preventDefault();
        open('edit');
      } else if (k === 'r') {
        e.preventDefault();
        open('reject');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, form, decide.isPending, approvable, comment, ev]);

  if (!pending) {
    const d = ev.decision;
    const status = d.status as Exclude<DecisionStatus, 'pending'>;
    return (
      <div className="border-t border-line bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm text-fg">
              <DecisionBadge status={d.status} />
              <span className="font-semibold tabular-nums">
                Final {formatMarks(d.finalMarks)} / {formatMarks(ev.maxMarks)}
              </span>
              {ev.ai.suggestedMarks !== null && d.finalMarks !== ev.ai.suggestedMarks && (
                <span className="text-xs text-fg-subtle tabular-nums">(AI suggested {formatMarks(ev.ai.suggestedMarks)})</span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-fg-subtle">
              {DONE_LABEL[status]} by {d.decidedByName ?? 'a teacher'} on {formatDateTime(d.decidedAt)}
            </p>
            {d.comment && <p className="mt-1 text-sm text-fg-muted">"{d.comment}"</p>}
          </div>
          <Button icon={<Undo2 className="size-4" aria-hidden />} loading={reopen.isPending} onClick={() => reopen.mutate(ev.id, { onSuccess: () => toast.info(`Q${ev.questionLabel} reopened`, 'It is pending again.') })}>
            Reopen
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-h-[60%] overflow-y-auto border-t border-line bg-surface p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
      {form && (
        <DecisionForm
          evaluation={ev}
          question={question}
          state={form}
          errors={errors}
          submitting={decide.isPending}
          onChange={setForm}
          onSubmit={submitForm}
          onCancel={() => setForm(null)}
        />
      )}
      <Input
        hideLabel
        label="Comment (optional)"
        placeholder="Add a comment to record with your decision (optional)"
        value={comment}
        maxLength={1000}
        className="h-9"
        onChange={(e) => setComment(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          icon={<Check className="size-4" aria-hidden />}
          disabled={!approvable || form !== null}
          loading={decide.isPending && form === null}
          title={approvable ? 'Accept the suggested marks as final (A)' : 'There is no AI suggestion to approve'}
          onClick={approve}
        >
          Approve
          {approvable && <span className="font-normal opacity-80 tabular-nums"> · {formatMarks(ev.ai.suggestedMarks)}</span>}
        </Button>
        <Button icon={<Pencil className="size-4" aria-hidden />} disabled={form?.mode === 'edit'} onClick={() => open('edit')} title="Change the marks (E)">
          Edit marks
        </Button>
        <Button variant="danger-ghost" icon={<Ban className="size-4" aria-hidden />} disabled={form?.mode === 'reject'} onClick={() => open('reject')} title="Discard the suggestion and enter your own marks (R)">
          Reject suggestion
        </Button>
      </div>
      <p className="mt-2 hidden items-center gap-1.5 text-xs text-fg-subtle md:flex">
        <Keyboard className="size-3.5" aria-hidden />
        <span>
          <kbd className="font-sans font-semibold">A</kbd> approve · <kbd className="font-sans font-semibold">E</kbd> edit · <kbd className="font-sans font-semibold">R</kbd> reject ·{' '}
          <kbd className="font-sans font-semibold">← →</kbd> or <kbd className="font-sans font-semibold">J K</kbd> change question · <kbd className="font-sans font-semibold">+ −</kbd> zoom
        </span>
      </p>
    </div>
  );
}
