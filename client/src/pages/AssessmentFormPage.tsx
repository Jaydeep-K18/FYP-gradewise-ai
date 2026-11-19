import { CopyPlus, Lock, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import type { Assessment } from '@gradewise/shared';
import { ErrorPanel, PageContainer, PageHeader } from '@/components/layout/common';
import { QuestionEditor } from '@/components/rubric/QuestionEditor';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Input, Textarea } from '@/components/ui/Field';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { validationIssues } from '@/lib/api';
import { formatMarks, pluralize } from '@/lib/format';
import { useAssessment, useCreateAssessment, useDuplicateAssessment, useUpdateAssessment } from '@/lib/queries';
import { toast } from '@/lib/toastStore';
import {
  draftFromAssessment,
  draftSnapshot,
  draftTotalMarks,
  duplicateQuestion,
  emptyDraft,
  emptyQuestion,
  validateDraft,
} from '@/lib/rubric';
import type { AssessmentDraft, FieldErrors, QuestionDraft } from '@/lib/rubric';

export function AssessmentFormPage() {
  const { id } = useParams<{ id: string }>();
  const q = useAssessment(id);

  if (id) {
    if (q.isPending) {
      return (
        <PageContainer>
          <PageSkeleton />
        </PageContainer>
      );
    }
    if (q.isError) {
      return (
        <PageContainer>
          <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />
        </PageContainer>
      );
    }
    const assessment = q.data.assessment;
    if (assessment.rubricLocked) return <LockedNotice assessment={assessment} />;
    return <RubricForm key={assessment.id} assessment={assessment} />;
  }
  return <RubricForm />;
}

function LockedNotice({ assessment }: { assessment: Assessment }) {
  const navigate = useNavigate();
  const duplicate = useDuplicateAssessment();
  const onDuplicate = (): void => {
    duplicate.mutate(assessment.id, {
      onSuccess: (res) => {
        toast.success('Assessment duplicated', 'You can now edit the copy.');
        navigate(`/assessments/${res.assessment.id}/edit`);
      },
    });
  };
  return (
    <PageContainer>
      <PageHeader title="Rubric is locked" back={{ to: `/assessments/${assessment.id}`, label: assessment.title }} />
      <Card>
        <CardBody className="flex flex-col items-start gap-4 sm:flex-row">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warn-soft text-warn">
            <Lock className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-semibold text-fg">{pluralize(assessment.stats.submissions, 'paper')} already uploaded</h2>
            <p className="mt-1 max-w-xl text-sm text-fg-muted">
              Changing questions or marking criteria after papers have been graded would make earlier suggestions and approvals inconsistent, so the rubric can no longer be edited. To use a
              different rubric, duplicate this assessment. The copy has the same questions and no papers.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" icon={<CopyPlus className="size-4" aria-hidden />} loading={duplicate.isPending} onClick={onDuplicate}>
                Duplicate assessment
              </Button>
              <Link to={`/assessments/${assessment.id}`} className={buttonClasses('secondary')}>
                Back to assessment
              </Link>
            </div>
          </div>
        </CardBody>
      </Card>
    </PageContainer>
  );
}

function RubricForm({ assessment }: { assessment?: Assessment }) {
  const navigate = useNavigate();
  const create = useCreateAssessment();
  const update = useUpdateAssessment(assessment?.id ?? '');
  const initial = useMemo(() => (assessment ? draftFromAssessment(assessment) : emptyDraft()), [assessment]);
  const initialSnapshot = useRef(draftSnapshot(initial));
  const [draft, setDraft] = useState<AssessmentDraft>(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState(false);

  const dirty = !saved && draftSnapshot(draft) !== initialSnapshot.current;
  const blocker = useBlocker(dirty);
  const validation = useMemo(() => validateDraft(draft), [draft]);
  const errors: FieldErrors = { ...serverErrors, ...(showErrors ? validation.errors : {}) };
  const saving = create.isPending || update.isPending;

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent): void => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const change = (next: AssessmentDraft): void => {
    setDraft(next);
    setServerErrors({});
  };
  const setQuestions = (questions: QuestionDraft[]): void => change({ ...draft, questions });

  const move = (i: number, dir: -1 | 1): void => {
    const j = i + dir;
    if (j < 0 || j >= draft.questions.length) return;
    const next = [...draft.questions];
    const a = next[i];
    const b = next[j];
    if (!a || !b) return;
    next[i] = b;
    next[j] = a;
    setQuestions(next);
  };

  const duplicateAt = (i: number): void => {
    const src = draft.questions[i];
    if (!src) return;
    const next = [...draft.questions];
    next.splice(i + 1, 0, duplicateQuestion(src, draft.questions));
    setQuestions(next);
  };

  const onSave = (): void => {
    setShowErrors(true);
    if (!validation.input) {
      toast.error('Fix the highlighted fields', 'Some parts of the rubric are incomplete or do not add up.');
      return;
    }
    const onError = (err: unknown): void => {
      const issues = validationIssues(err);
      if (issues.length > 0) {
        const mapped: FieldErrors = {};
        for (const it of issues) if (!(it.path in mapped)) mapped[it.path] = it.message;
        setServerErrors(mapped);
      }
    };
    const onSuccess = (res: { assessment: Assessment }): void => {
      setSaved(true);
      toast.success(assessment ? 'Rubric saved' : 'Assessment created');
      // Defer so the blocker sees `saved` before navigation.
      setTimeout(() => navigate(`/assessments/${res.assessment.id}`), 0);
    };
    if (assessment) update.mutate(validation.input, { onSuccess, onError });
    else create.mutate(validation.input, { onSuccess, onError });
  };

  const total = draftTotalMarks(draft);

  return (
    <PageContainer>
      <PageHeader
        title={assessment ? 'Edit rubric' : 'New assessment'}
        description="Questions, answer keys and marking criteria. The AI grades against exactly this rubric and never changes it."
        back={assessment ? { to: `/assessments/${assessment.id}`, label: assessment.title } : { to: '/assessments', label: 'Assessments' }}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
        noValidate
        className="space-y-6 pb-24"
      >
        <Card>
          <CardBody className="grid gap-4 md:grid-cols-2">
            <Input
              label="Title"
              wrapperClassName="md:col-span-2"
              placeholder="e.g. Physics mid-term, Class 10B"
              value={draft.title}
              error={errors.title}
              onChange={(e) => change({ ...draft, title: e.target.value })}
            />
            <Input label="Subject (optional)" value={draft.subject} error={errors.subject} onChange={(e) => change({ ...draft, subject: e.target.value })} />
            <Textarea
              label="Description (optional)"
              rows={2}
              value={draft.description}
              error={errors.description}
              onChange={(e) => change({ ...draft, description: e.target.value })}
            />
          </CardBody>
        </Card>

        {errors.questions && (
          <p role="alert" className="text-sm font-medium text-danger">
            {errors.questions}
          </p>
        )}

        <div className="space-y-4">
          {draft.questions.map((question, i) => (
            <QuestionEditor
              key={question.key}
              index={i}
              count={draft.questions.length}
              question={question}
              errors={errors}
              onChange={(next) => setQuestions(draft.questions.map((x, xi) => (xi === i ? next : x)))}
              onRemove={() => setQuestions(draft.questions.filter((_, xi) => xi !== i))}
              onDuplicate={() => duplicateAt(i)}
              onMove={(dir) => move(i, dir)}
            />
          ))}
        </div>

        <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setQuestions([...draft.questions, emptyQuestion(draft.questions)])}>
          Add question
        </Button>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:left-16 lg:left-60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <p className="text-sm text-fg-muted tabular-nums" aria-live="polite">
              <span className="font-semibold text-fg">{pluralize(draft.questions.length, 'question')}</span> · total{' '}
              <span className="font-semibold text-fg">{formatMarks(total)} marks</span>
              {dirty && <span className="ml-3 text-warn">Unsaved changes</span>}
            </p>
            <div className="flex gap-2">
              <Link to={assessment ? `/assessments/${assessment.id}` : '/assessments'} className={buttonClasses('secondary')}>
                Cancel
              </Link>
              <Button type="submit" variant="primary" loading={saving}>
                {assessment ? 'Save rubric' : 'Create assessment'}
              </Button>
            </div>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title="Discard unsaved changes?"
        message="You have edits to this rubric that have not been saved. If you leave now they will be lost."
        confirmLabel="Discard changes"
        tone="danger"
      />
    </PageContainer>
  );
}
