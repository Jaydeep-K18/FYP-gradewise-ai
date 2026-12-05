import { CircleCheck, History } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Assessment, SubmissionDetailResponse } from '@gradewise/shared';
import { AnswerSection, QuestionBlock, ReasonsSection } from '@/components/review/AnswerPanel';
import { DecisionBar } from '@/components/review/DecisionBar';
import { DocumentViewer, clampZoom, ZOOM_STEP } from '@/components/review/DocumentViewer';
import type { ViewerState } from '@/components/review/DocumentViewer';
import { HistoryDrawer } from '@/components/review/HistoryDrawer';
import { shouldHandleShortcut } from '@/components/review/keyboard';
import { QuestionNavigator } from '@/components/review/QuestionNavigator';
import { StudentHeader } from '@/components/review/StudentHeader';
import { SuggestionPanel } from '@/components/review/SuggestionPanel';
import { ErrorPanel } from '@/components/layout/common';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { reviewLink } from '@/components/workspace/QueueList';
import { useAssessment, useReviewQueue, useSubmission } from '@/lib/queries';

export function ReviewPage() {
  const { id: assessmentId = '', submissionId = '' } = useParams<{ id: string; submissionId: string }>();
  const sub = useSubmission(submissionId);
  const assessment = useAssessment(assessmentId);

  if (sub.isPending || assessment.isPending) {
    return (
      <div role="status" aria-label="Loading review workspace" className="grid h-full gap-4 p-4 lg:grid-cols-2">
        <Skeleton className="h-full min-h-96" />
        <Skeleton className="h-full min-h-96" />
      </div>
    );
  }
  const error = sub.error ?? assessment.error;
  if (sub.isError || assessment.isError || !sub.data || !assessment.data) {
    return (
      <div className="p-6">
        <ErrorPanel
          error={error}
          title="We could not open this paper"
          onRetry={() => {
            void sub.refetch();
            void assessment.refetch();
          }}
        />
      </div>
    );
  }
  if (sub.data.submission.assessmentId !== assessmentId) {
    return (
      <div className="p-6">
        <ErrorPanel error={new Error('This paper belongs to a different assessment.')} title="Paper not found" />
      </div>
    );
  }
  return <ReviewWorkspace detail={sub.data} assessment={assessment.data.assessment} />;
}

function ReviewWorkspace({ detail, assessment }: { detail: SubmissionDetailResponse; assessment: Assessment }) {
  const { submission, extraction, evaluations } = detail;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [viewer, setViewer] = useState<ViewerState>({ page: 1, zoom: 1, rotation: 0 });
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const queue = useReviewQueue(assessment.id, 'pending');

  const qParam = params.get('q');
  const selected = useMemo(
    () => evaluations.find((e) => e.questionId === qParam) ?? evaluations.find((e) => e.decision.status === 'pending') ?? evaluations[0],
    [evaluations, qParam],
  );
  const selectedIndex = selected ? evaluations.findIndex((e) => e.id === selected.id) : -1;
  const question = selected ? assessment.questions.find((q) => q.id === selected.questionId) : undefined;
  const answer = selected ? extraction?.answers.find((a) => a.questionId === selected.questionId) : undefined;
  // HTR answers carry their individual lines: show each line's box, marking those the recogniser was unsure about.
  const regions = useMemo(
    () => (answer?.lines?.length ? answer.lines.map((l) => ({ page: l.page, box: l.box, low: l.lowConfidence })) : (answer?.regions ?? [])),
    [answer],
  );
  const answerPages = useMemo(() => Array.from(new Set([...(answer?.pages ?? []), ...regions.map((r) => r.page)])), [answer, regions]);

  const selectQuestion = useCallback(
    (questionId: string): void => {
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          n.set('q', questionId);
          return n;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // Jump the scan to where the selected answer is written.
  const selectedQuestionId = selected?.questionId;
  useEffect(() => {
    setActiveQuote(null);
    const firstPage = regions[0]?.page ?? answerPages[0];
    if (firstPage !== undefined) setViewer((v) => ({ ...v, page: firstPage }));
    // Only when the question changes, not when the same answer's data refreshes.
  }, [selectedQuestionId]);

  const step = useCallback(
    (delta: 1 | -1): void => {
      const target = evaluations[selectedIndex + delta];
      if (target) selectQuestion(target.questionId);
    },
    [evaluations, selectedIndex, selectQuestion],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!shouldHandleShortcut(e)) return;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'j') step(1);
      else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'k') step(-1);
      else if (e.key === '+' || e.key === '=') setViewer((v) => ({ ...v, zoom: clampZoom(v.zoom + ZOOM_STEP) }));
      else if (e.key === '-' || e.key === '_') setViewer((v) => ({ ...v, zoom: clampZoom(v.zoom - ZOOM_STEP) }));
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  const afterDecision = (decidedId: string): void => {
    const next =
      evaluations.slice(selectedIndex + 1).find((e) => e.id !== decidedId && e.decision.status === 'pending') ??
      evaluations.find((e) => e.id !== decidedId && e.decision.status === 'pending');
    if (next) selectQuestion(next.questionId);
  };

  const allDecided = evaluations.length > 0 && evaluations.every((e) => e.decision.status !== 'pending');
  const nextPaper = queue.data?.items.find((i) => i.submissionId !== submission.id);

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="h-[55dvh] shrink-0 border-b border-line lg:h-full lg:min-w-0 lg:flex-[11] lg:border-r lg:border-b-0">
        <DocumentViewer
          submission={submission}
          regions={regions}
          markedPages={answerPages}
          state={viewer}
          onChange={(patch) => setViewer((v) => ({ ...v, ...patch }))}
        />
      </div>

      <div className="flex min-h-[32rem] min-w-0 flex-col bg-surface lg:h-full lg:min-h-0 lg:flex-[9]">
        <StudentHeader submission={submission} extraction={extraction} />
        {evaluations.length > 0 && <QuestionNavigator evaluations={evaluations} selectedId={selected?.questionId} onSelect={selectQuestion} />}

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {allDecided && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ok-line bg-ok-soft p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-ok">
                <CircleCheck className="size-4" aria-hidden />
                Every question on this paper has your decision.
              </p>
              {nextPaper ? (
                <Link to={reviewLink(nextPaper)} className={buttonClasses('primary', 'sm')}>
                  Next paper
                </Link>
              ) : (
                <Button size="sm" variant="primary" onClick={() => navigate(`/assessments/${assessment.id}?tab=results`)}>
                  View results
                </Button>
              )}
            </div>
          )}

          {!selected ? (
            <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-sm text-fg-muted">
              {submission.status === 'failed'
                ? 'This paper failed to process, so there is nothing to review. Retry it from the Papers tab.'
                : 'There are no evaluations for this paper yet. They appear once processing has finished.'}
            </p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <QuestionBlock question={question} evaluation={selected} />
                </div>
                <Button size="sm" variant="ghost" icon={<History className="size-4" aria-hidden />} onClick={() => setHistoryOpen(true)}>
                  History
                </Button>
              </div>
              <AnswerSection
                key={selected.id}
                answer={answer}
                evaluation={selected}
                isMock={extraction?.isMock ?? false}
                reasons={selected.review.reasons}
                highlight={activeQuote}
                unassignedText={extraction?.unassignedText ?? ''}
              />
              <ReasonsSection reasons={selected.review.reasons} />
              <SuggestionPanel evaluation={selected} question={question} activeQuote={activeQuote} onQuote={setActiveQuote} />
            </>
          )}
        </div>

        {selected && <DecisionBar key={selected.id} evaluation={selected} question={question} onDecided={afterDecision} />}
      </div>

      {selected && (
        <HistoryDrawer
          evaluationId={selected.id}
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          label={`Question ${selected.questionLabel} · ${submission.studentName}`}
        />
      )}
    </div>
  );
}
