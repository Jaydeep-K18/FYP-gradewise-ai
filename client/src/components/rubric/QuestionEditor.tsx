import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, Copy, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Field';
import { formatMarks } from '@/lib/format';
import { emptyCriterion, marksBalance } from '@/lib/rubric';
import type { CriterionDraft, FieldErrors, QuestionDraft } from '@/lib/rubric';

export function MarksBalanceNote({ question, error }: { question: QuestionDraft; error?: string | undefined }) {
  const b = marksBalance(question);
  if (error) {
    return (
      <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-danger">
        <CircleAlert className="size-4 shrink-0" aria-hidden />
        {error}. Criteria total {formatMarks(b.total)}
        {b.max !== null && <> of {formatMarks(b.max)}</>}.
      </p>
    );
  }
  if (b.max === null || b.max <= 0) {
    return <p className="text-sm text-fg-muted tabular-nums">Criteria total {formatMarks(b.total)}. Set the maximum marks above.</p>;
  }
  if (b.balanced) {
    return (
      <p className="flex items-center gap-1.5 text-sm font-medium text-ok tabular-nums">
        <CircleCheck className="size-4 shrink-0" aria-hidden />
        Criteria add up to {formatMarks(b.max)} marks
      </p>
    );
  }
  const remaining = b.remaining ?? 0;
  return (
    <p className="flex items-center gap-1.5 text-sm font-medium text-warn tabular-nums">
      <CircleAlert className="size-4 shrink-0" aria-hidden />
      Criteria total {formatMarks(b.total)} of {formatMarks(b.max)}:{' '}
      {remaining > 0 ? `${formatMarks(remaining)} marks still to allocate` : `${formatMarks(-remaining)} marks over`}
    </p>
  );
}

export function QuestionEditor({
  index,
  count,
  question,
  errors,
  onChange,
  onRemove,
  onDuplicate,
  onMove,
}: {
  index: number;
  count: number;
  question: QuestionDraft;
  errors: FieldErrors;
  onChange: (next: QuestionDraft) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const p = `questions.${index}`;
  const set = <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]): void => onChange({ ...question, [key]: value });
  const setCriterion = (ci: number, patch: Partial<CriterionDraft>): void =>
    set(
      'criteria',
      question.criteria.map((c, i) => (i === ci ? { ...c, ...patch } : c)),
    );

  return (
    <Card aria-label={`Question ${question.label || index + 1}`}>
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
        <Input
          label="Question no."
          wrapperClassName="w-24"
          value={question.label}
          error={errors[`${p}.label`]}
          maxLength={12}
          onChange={(e) => set('label', e.target.value)}
        />
        <Input
          label="Max marks"
          wrapperClassName="w-28"
          type="number"
          inputMode="decimal"
          min={0}
          step={0.5}
          value={question.maxMarks}
          error={errors[`${p}.maxMarks`]}
          onChange={(e) => set('maxMarks', e.target.value)}
        />
        <div className="ml-auto flex items-center gap-1 pb-1">
          <IconButton label="Move question up" disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Move question down" disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Duplicate question" onClick={onDuplicate}>
            <Copy className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Remove question" disabled={count === 1} onClick={onRemove} className="hover:bg-danger-soft hover:text-danger">
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <Textarea label="Question" value={question.text} error={errors[`${p}.text`]} onChange={(e) => set('text', e.target.value)} />
        <Textarea
          label="Answer key"
          hint="The model answer the AI compares each student's response against."
          rows={4}
          value={question.modelAnswer}
          error={errors[`${p}.modelAnswer`]}
          onChange={(e) => set('modelAnswer', e.target.value)}
        />
        <Textarea
          label="Grading notes (optional)"
          hint='Extra instructions for the grader, for example "accept any two valid examples".'
          rows={2}
          value={question.gradingNotes}
          error={errors[`${p}.gradingNotes`]}
          onChange={(e) => set('gradingNotes', e.target.value)}
        />

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-fg">Marking criteria</legend>
          <ul className="space-y-2">
            {question.criteria.map((c, ci) => (
              <li key={c.key} className="flex items-start gap-2">
                <Input
                  hideLabel
                  label={`Criterion ${ci + 1} description`}
                  wrapperClassName="min-w-0 flex-1"
                  placeholder="What the student must show to earn these marks"
                  value={c.description}
                  error={errors[`${p}.criteria.${ci}.description`]}
                  onChange={(e) => setCriterion(ci, { description: e.target.value })}
                />
                <Input
                  hideLabel
                  label={`Criterion ${ci + 1} marks`}
                  wrapperClassName="w-24 shrink-0"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.5}
                  placeholder="Marks"
                  value={c.marks}
                  error={errors[`${p}.criteria.${ci}.marks`]}
                  onChange={(e) => setCriterion(ci, { marks: e.target.value })}
                />
                <IconButton
                  label={`Remove criterion ${ci + 1}`}
                  disabled={question.criteria.length === 1}
                  className="mt-1 hover:bg-danger-soft hover:text-danger"
                  onClick={() =>
                    set(
                      'criteria',
                      question.criteria.filter((_, i) => i !== ci),
                    )
                  }
                >
                  <Trash2 className="size-4" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => set('criteria', [...question.criteria, emptyCriterion()])}>
              Add criterion
            </Button>
            <MarksBalanceNote question={question} error={errors[`${p}.criteria`]} />
          </div>
        </fieldset>
      </div>
    </Card>
  );
}
