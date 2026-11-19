import { Search } from 'lucide-react';
import { useState } from 'react';
import type { Assessment, Submission } from '@gradewise/shared';
import { ErrorPanel } from '@/components/layout/common';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { BatchProgress } from '@/components/workspace/BatchProgress';
import { SubmissionRow } from '@/components/workspace/SubmissionRow';
import { UploadPanel } from '@/components/workspace/UploadPanel';
import { pluralize } from '@/lib/format';
import { useDeleteSubmission, useProgress, useReprocessSubmission, useSubmissions } from '@/lib/queries';
import { toast } from '@/lib/toastStore';

export function PapersTab({ assessment }: { assessment: Assessment }) {
  const progress = useProgress(assessment.id);
  const subs = useSubmissions(assessment.id, progress.data?.active ?? false);
  const del = useDeleteSubmission();
  const reprocess = useReprocessSubmission();
  const [filter, setFilter] = useState('');
  const [toDelete, setToDelete] = useState<Submission | null>(null);
  const [toReprocess, setToReprocess] = useState<Submission | null>(null);

  const doReprocess = (s: Submission): void =>
    reprocess.mutate(
      { id: s.id, assessmentId: s.assessmentId },
      {
        onSuccess: () => toast.success('Paper re-queued', 'Reading and grading will run again.'),
        onSettled: () => setToReprocess(null),
      },
    );

  const rows = (subs.data?.submissions ?? []).filter((s) => {
    const f = filter.trim().toLowerCase();
    return !f || s.studentName.toLowerCase().includes(f) || s.studentId.toLowerCase().includes(f);
  });

  return (
    <div className="space-y-6">
      <UploadPanel assessmentId={assessment.id} />
      {progress.data && <BatchProgress progress={progress.data} />}

      {subs.isPending && <Skeleton className="h-48" />}
      {subs.isError && <ErrorPanel error={subs.error} onRetry={() => void subs.refetch()} />}
      {subs.data &&
        (subs.data.submissions.length === 0 ? (
          <EmptyState title="No papers uploaded yet" description="Uploaded papers appear here with their processing status and review progress." />
        ) : (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
              <h2 className="text-base font-semibold text-fg">{pluralize(subs.data.submissions.length, 'paper')}</h2>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
                <input
                  type="search"
                  aria-label="Search papers by student name or ID"
                  placeholder="Search students"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="h-9 w-56 rounded-lg border border-line-strong bg-surface pr-3 pl-8 text-sm"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead>
                  <tr className="text-xs text-fg-subtle uppercase">
                    <th scope="col" className="px-4 py-2 font-medium">Student</th>
                    <th scope="col" className="px-4 py-2 font-medium">Status</th>
                    <th scope="col" className="px-4 py-2 font-medium">Pages</th>
                    <th scope="col" className="px-4 py-2 font-medium">Review progress</th>
                    <th scope="col" className="px-4 py-2 font-medium">Total</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <SubmissionRow
                      key={s.id}
                      submission={s}
                      reprocessing={reprocess.isPending && reprocess.variables?.id === s.id}
                      onDelete={() => setToDelete(s)}
                      onReprocess={() => (s.status === 'failed' ? doReprocess(s) : setToReprocess(s))}
                    />
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-fg-muted">No students match "{filter}".</p>}
            </div>
          </Card>
        ))}

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title={`Delete ${toDelete?.studentName ?? 'paper'}?`}
        message="This permanently deletes the scanned paper, the AI suggestions and any decisions recorded for this student. It cannot be undone."
        confirmLabel="Delete paper"
        tone="danger"
        loading={del.isPending}
        onConfirm={() =>
          toDelete &&
          del.mutate(
            { id: toDelete.id, assessmentId: toDelete.assessmentId },
            {
              onSuccess: () => toast.success('Paper deleted'),
              onSettled: () => setToDelete(null),
            },
          )
        }
      />
      <ConfirmDialog
        open={toReprocess !== null}
        onClose={() => setToReprocess(null)}
        title={`Reprocess ${toReprocess?.studentName ?? 'paper'}?`}
        message="The paper is read and graded again, replacing the current AI suggestions. If any question already has your decision, the server will refuse until you reopen it."
        confirmLabel="Reprocess"
        loading={reprocess.isPending}
        onConfirm={() => toReprocess && doReprocess(toReprocess)}
      />
    </div>
  );
}
