import { useQueryClient } from '@tanstack/react-query';
import { CopyPlus, Lock, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Assessment } from '@gradewise/shared';
import { ErrorPanel, PageContainer, PageHeader } from '@/components/layout/common';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { Tabs, tabButtonId, tabPanelId } from '@/components/ui/Tabs';
import { Tooltip } from '@/components/ui/Tooltip';
import { ActivityTab } from '@/components/workspace/ActivityTab';
import { InsightsTab } from '@/components/workspace/InsightsTab';
import { OverviewTab } from '@/components/workspace/OverviewTab';
import { PapersTab } from '@/components/workspace/PapersTab';
import { ResultsTab } from '@/components/workspace/ResultsTab';
import { ReviewQueueTab } from '@/components/workspace/ReviewQueueTab';
import { formatMarks, pluralize } from '@/lib/format';
import { qk, useAssessment, useDeleteAssessment, useDuplicateAssessment, useProgress } from '@/lib/queries';
import { toast } from '@/lib/toastStore';

const TAB_IDS = ['overview', 'papers', 'review', 'results', 'insights', 'activity'] as const;
type TabId = (typeof TAB_IDS)[number];

const isTab = (v: string | null): v is TabId => TAB_IDS.includes(v as TabId);

export function AssessmentWorkspacePage() {
  const { id = '' } = useParams<{ id: string }>();
  const q = useAssessment(id);

  if (q.isPending) {
    return (
      <PageContainer wide>
        <PageSkeleton />
      </PageContainer>
    );
  }
  if (q.isError) {
    return (
      <PageContainer wide>
        <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />
      </PageContainer>
    );
  }
  return <Workspace assessment={q.data.assessment} />;
}

function Workspace({ assessment }: { assessment: Assessment }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useDeleteAssessment();
  const duplicate = useDuplicateAssessment();
  const progress = useProgress(assessment.id);

  const raw = params.get('tab');
  const tab: TabId = isTab(raw) ? raw : 'overview';
  const setTab = (next: string): void => {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('tab', next);
        return n;
      },
      { replace: true },
    );
  };

  // While papers are processing, keep counts, queues and results in step with the progress poll.
  const signature = progress.data ? JSON.stringify(progress.data.byStatus) : '';
  useEffect(() => {
    if (!signature) return;
    for (const key of [qk.assessmentDetail(assessment.id), qk.submissions(assessment.id), qk.queue(assessment.id), qk.results(assessment.id)]) {
      void qc.invalidateQueries({ queryKey: key });
    }
  }, [signature, assessment.id, qc]);

  const { stats } = assessment;

  const editButton = assessment.rubricLocked ? (
    <Tooltip text="Locked because papers have been uploaded. Duplicate the assessment to change the rubric.">
      <Button variant="secondary" icon={<Lock className="size-4" aria-hidden />} onClick={() => navigate(`/assessments/${assessment.id}/edit`)}>
        Rubric locked
      </Button>
    </Tooltip>
  ) : (
    <Link to={`/assessments/${assessment.id}/edit`} className={buttonClasses('secondary')}>
      <Pencil className="size-4" aria-hidden />
      Edit rubric
    </Link>
  );

  return (
    <PageContainer wide>
      <PageHeader
        title={assessment.title}
        back={{ to: '/assessments', label: 'Assessments' }}
        meta={
          <>
            {assessment.subject && <span>{assessment.subject}</span>}
            <span>{pluralize(assessment.questions.length, 'question')}</span>
            <span className="tabular-nums">{formatMarks(assessment.totalMarks)} marks in total</span>
          </>
        }
        description={assessment.description || undefined}
        actions={
          <>
            {editButton}
            <Button
              icon={<CopyPlus className="size-4" aria-hidden />}
              loading={duplicate.isPending}
              onClick={() =>
                duplicate.mutate(assessment.id, {
                  onSuccess: (res) => {
                    toast.success('Assessment duplicated');
                    navigate(`/assessments/${res.assessment.id}`);
                  },
                })
              }
            >
              Duplicate
            </Button>
            <Button variant="danger-ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </>
        }
      />

      <Tabs
        label="Assessment sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'papers', label: 'Papers', count: stats.submissions },
          { id: 'review', label: 'Review queue', count: stats.evaluationsPending },
          { id: 'results', label: 'Results' },
          { id: 'insights', label: 'Insights' },
          { id: 'activity', label: 'Activity' },
        ]}
      />

      <div role="tabpanel" id={tabPanelId(tab)} aria-labelledby={tabButtonId(tab)} className="pt-6">
        {tab === 'overview' && <OverviewTab assessment={assessment} />}
        {tab === 'papers' && <PapersTab assessment={assessment} />}
        {tab === 'review' && <ReviewQueueTab assessment={assessment} />}
        {tab === 'results' && <ResultsTab assessment={assessment} />}
        {tab === 'insights' && <InsightsTab assessmentId={assessment.id} />}
        {tab === 'activity' && <ActivityTab assessmentId={assessment.id} />}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete "${assessment.title}"?`}
        message={`This permanently deletes the assessment, its ${pluralize(stats.submissions, 'uploaded paper')}, the scanned files and every suggestion and decision. This cannot be undone.`}
        confirmLabel="Delete assessment"
        tone="danger"
        loading={del.isPending}
        onConfirm={() =>
          del.mutate(assessment.id, {
            onSuccess: () => {
              toast.success('Assessment deleted');
              navigate('/assessments', { replace: true });
            },
          })
        }
      />
    </PageContainer>
  );
}
