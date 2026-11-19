import type { FormEvent } from 'react';
import type { Evaluation, Question } from '@gradewise/shared';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { formatMarks } from '@/lib/format';
import { criteriaSum, hasCriteria } from '@/lib/decision';
import type { DecisionErrors, DecisionFormState } from '@/lib/decision';

/** Edit / reject form. State lives in the parent so it can be validated and submitted there. */
export function DecisionForm({
  evaluation: ev,
  question,
  state,
  errors,
  submitting,
  onChange,
  onSubmit,
  onCancel,
}: {
  evaluation: Evaluation;
  question: Question | undefined;
  state: DecisionFormState;
  errors: DecisionErrors;
  submitting: boolean;
  onChange: (next: DecisionFormState) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const perCriterion = state.mode === 'edit' && state.entry === 'criteria' && hasCriteria(ev);
  const canSwitch = state.mode === 'edit' && hasCriteria(ev);
  const sum = criteriaSum(ev, state);
  const title = state.mode === 'edit' ? 'Edit marks' : 'Reject suggestion and record your own marks';

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
      aria-label={title}
      noValidate
      className="mb-3 rounded-lg border border-line bg-sunken/50 p-3"
    >
      <p className="text-sm font-semibold text-fg">{title}</p>
      {state.mode === 'reject' && <p className="mt-0.5 text-xs text-fg-muted">The AI suggestion is discarded. Only the marks you enter here become final.</p>}

      {perCriterion ? (
        <div className="mt-3 space-y-2">
          {ev.ai.criteria.map((c, i) => (
            <div key={c.criterionId} className="flex items-start gap-3">
              <label htmlFor={`crit-${c.criterionId}`} className="min-w-0 flex-1 pt-2 text-sm text-fg-muted">
                {question?.criteria.find((x) => x.id === c.criterionId)?.description ?? `Criterion ${i + 1}`}
              </label>
              <div className="flex shrink-0 items-start gap-1.5">
                <Input
                  id={`crit-${c.criterionId}`}
                  hideLabel
                  label={`Marks for criterion ${i + 1}`}
                  type="number"
                  inputMode="decimal"
                  step={0.5}
                  min={0}
                  max={c.maxMarks}
                  className="h-9 w-20 tabular-nums"
                  autoFocus={i === 0}
                  value={state.criteria[c.criterionId] ?? ''}
                  error={errors.criteria[c.criterionId]}
                  onChange={(e) => onChange({ ...state, criteria: { ...state.criteria, [c.criterionId]: e.target.value } })}
                />
                <span className="pt-2 text-sm text-fg-subtle tabular-nums">/ {formatMarks(c.maxMarks)}</span>
              </div>
            </div>
          ))}
          <p className="border-t border-line pt-2 text-sm font-semibold text-fg tabular-nums" aria-live="polite">
            Final mark: {formatMarks(sum)} / {formatMarks(ev.maxMarks)}
          </p>
          {errors.direct && (
            <p role="alert" className="text-xs font-medium text-danger">
              {errors.direct}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex items-start gap-2">
          <Input
            label="Final marks"
            type="number"
            inputMode="decimal"
            step={0.5}
            min={0}
            max={ev.maxMarks}
            className="h-9 w-28 tabular-nums"
            autoFocus
            value={state.direct}
            error={errors.direct}
            onChange={(e) => onChange({ ...state, direct: e.target.value })}
          />
          <span className="pt-8 text-sm text-fg-subtle tabular-nums">/ {formatMarks(ev.maxMarks)}</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {canSwitch ? (
          <button
            type="button"
            className="text-xs font-medium text-accent hover:underline"
            onClick={() => onChange({ ...state, entry: perCriterion ? 'direct' : 'criteria' })}
          >
            {perCriterion ? 'Enter one final mark instead' : 'Enter marks per criterion instead'}
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button size="sm" type="submit" variant={state.mode === 'reject' ? 'danger' : 'primary'} loading={submitting}>
            {state.mode === 'edit' ? 'Save edited marks' : 'Reject and record marks'}
          </Button>
        </div>
      </div>
    </form>
  );
}
