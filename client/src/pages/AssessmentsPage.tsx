import { FilePlus2, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorPanel, PageContainer, PageHeader } from '@/components/layout/common';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { AssessmentCard } from '@/components/workspace/AssessmentCard';
import { useAssessments } from '@/lib/queries';

export function AssessmentsPage() {
  const q = useAssessments();
  const newButton = (
    <Link to="/assessments/new" className={buttonClasses('primary')}>
      <FilePlus2 className="size-4" aria-hidden />
      New assessment
    </Link>
  );

  return (
    <PageContainer>
      <PageHeader title="Assessments" description="Each assessment holds a rubric, the uploaded papers and your review decisions." actions={q.data?.assessments.length ? newButton : undefined} />
      {q.isPending && (
        <div role="status" aria-label="Loading assessments" className="grid gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      )}
      {q.isError && <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />}
      {q.data &&
        (q.data.assessments.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-6" aria-hidden />}
            title="No assessments yet"
            description="Create an assessment with its questions and marking criteria, then upload scanned answer sheets."
            action={newButton}
          />
        ) : (
          <div className="grid gap-3">
            {q.data.assessments.map((a) => (
              <AssessmentCard key={a.id} assessment={a} />
            ))}
          </div>
        ))}
    </PageContainer>
  );
}
