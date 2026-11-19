import { Check, Pencil, RotateCw, Trash2, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Submission } from '@gradewise/shared';
import { SubmissionStatusBadge } from '@/components/domain/badges';
import { Badge } from '@/components/ui/Badge';
import { Button, IconButton, buttonClasses } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatMarks, pluralize } from '@/lib/format';
import { useUpdateSubmission } from '@/lib/queries';
import { toast } from '@/lib/toastStore';

export function SubmissionRow({
  submission: s,
  onDelete,
  onReprocess,
  reprocessing,
}: {
  submission: Submission;
  onDelete: () => void;
  onReprocess: () => void;
  reprocessing: boolean;
}) {
  const update = useUpdateSubmission();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(s.studentName);
  const [studentId, setStudentId] = useState(s.studentId);
  const [error, setError] = useState<string | null>(null);

  const reviewable = s.status === 'needs_review' || s.status === 'finalized';
  const pages = s.pages.length;

  const startEdit = (): void => {
    setName(s.studentName);
    setStudentId(s.studentId);
    setError(null);
    setEditing(true);
  };

  const save = (): void => {
    if (!name.trim()) {
      setError('Enter the student name');
      return;
    }
    update.mutate(
      { id: s.id, assessmentId: s.assessmentId, update: { studentName: name.trim(), studentId: studentId.trim() } },
      {
        onSuccess: () => {
          setEditing(false);
          toast.success('Student details updated');
        },
      },
    );
  };

  const { progress: p } = s;

  return (
    <tr className="border-t border-line align-top">
      <td className="px-4 py-3">
        {editing ? (
          <form
            className="flex min-w-56 flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              aria-label="Student name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 rounded-md border border-line-strong bg-surface px-2 text-sm"
              autoFocus
            />
            <input
              aria-label="Student ID"
              placeholder="Student ID"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="h-8 rounded-md border border-line-strong bg-surface px-2 text-sm"
            />
            {error && <p role="alert" className="text-xs text-danger">{error}</p>}
            <div className="flex gap-1">
              <Button type="submit" size="sm" variant="primary" icon={<Check className="size-4" aria-hidden />} loading={update.isPending}>
                Save
              </Button>
              <Button size="sm" variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex items-start gap-1">
            <div className="min-w-0">
              <p className="font-medium text-fg">{s.studentName || 'Unnamed student'}</p>
              <p className="text-xs text-fg-subtle">{s.studentId ? `ID ${s.studentId}` : 'No ID'}</p>
              {s.identityMismatch && (
                <p className="mt-1">
                  <Badge tone="warn" icon={<TriangleAlert className="size-3.5" aria-hidden />}>
                    Name or ID on paper differs
                  </Badge>
                </p>
              )}
            </div>
            <IconButton label={`Edit details for ${s.studentName}`} className="size-7" onClick={startEdit}>
              <Pencil className="size-3.5" aria-hidden />
            </IconButton>
          </div>
        )}
      </td>
      <td className="px-4 py-3">
        <SubmissionStatusBadge status={s.status} />
        {s.status === 'failed' && (
          <p className="mt-1.5 max-w-64 text-xs text-danger">{s.error ?? 'Processing failed.'}</p>
        )}
      </td>
      <td className="px-4 py-3 text-sm tabular-nums text-fg-muted">{pages > 0 ? pluralize(pages, 'page') : '—'}</td>
      <td className="px-4 py-3">
        {reviewable ? (
          <div className="w-40">
            <p className="text-sm tabular-nums text-fg">
              {p.decided} / {p.questionsTotal} decided
            </p>
            <ProgressBar className="mt-1" value={p.decided} max={p.questionsTotal} label={`${s.studentName}: questions decided`} tone="ok" />
            {p.requiredPending > 0 && <p className="mt-1 text-xs font-medium text-danger">{p.requiredPending} required</p>}
          </div>
        ) : (
          <span className="text-sm text-fg-subtle">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm tabular-nums">
        {s.finalTotal !== null ? (
          <p>
            <span className="font-semibold text-fg">Final {formatMarks(s.finalTotal)}</span>
            <span className="text-fg-subtle"> / {formatMarks(s.maxTotal)}</span>
          </p>
        ) : s.suggestedTotal !== null ? (
          <p className="text-fg-muted">
            <span className="italic">Suggested {formatMarks(s.suggestedTotal)}</span>
            <span className="text-fg-subtle"> / {formatMarks(s.maxTotal)}</span>
            <span className="block text-xs text-fg-subtle">not final</span>
          </p>
        ) : (
          <span className="text-fg-subtle">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          {s.status === 'failed' && (
            <Button size="sm" variant="secondary" icon={<RotateCw className="size-4" aria-hidden />} loading={reprocessing} onClick={onReprocess}>
              Retry
            </Button>
          )}
          {reviewable && (
            <Link to={`/assessments/${s.assessmentId}/review/${s.id}`} className={buttonClasses('secondary', 'sm')}>
              {s.status === 'finalized' ? 'Open' : 'Review'}
            </Link>
          )}
          {reviewable && (
            <IconButton label={`Reprocess ${s.studentName}`} disabled={reprocessing} onClick={onReprocess}>
              <RotateCw className="size-4" aria-hidden />
            </IconButton>
          )}
          <IconButton label={`Delete ${s.studentName}`} className="hover:bg-danger-soft hover:text-danger" onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}
