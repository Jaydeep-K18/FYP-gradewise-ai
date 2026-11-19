import { clsx } from 'clsx';
import { CircleAlert, FileText, ImageIcon, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { UPLOAD_LIMITS } from '@gradewise/shared';
import type { RejectedUpload, UploadMode } from '@gradewise/shared';
import { Button, IconButton } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatBytes, pluralize } from '@/lib/format';
import { useUploadSubmissions } from '@/lib/queries';
import { toast } from '@/lib/toastStore';
import { addFiles } from '@/lib/uploads';
import type { ClientRejection } from '@/lib/uploads';

const MODES: { id: UploadMode; title: string; text: string }[] = [
  { id: 'per_file', title: 'Each file is one student', text: 'Use this for one PDF per student, or one photo per student. Names come from the file names.' },
  { id: 'single', title: "All files are one student's pages", text: 'Use this when a single paper was photographed page by page.' },
];

function RejectionList({ title, items, onDismiss }: { title: string; items: ClientRejection[]; onDismiss: () => void }) {
  if (items.length === 0) return null;
  return (
    <div role="alert" className="mt-4 rounded-lg border border-danger-line bg-danger-soft p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium text-danger">
          <CircleAlert className="size-4" aria-hidden />
          {title}
        </p>
        <IconButton label="Dismiss" className="size-6" onClick={onDismiss}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <ul className="mt-2 space-y-1 text-sm text-fg-muted">
        {items.map((r, i) => (
          <li key={`${r.name}-${i}`}>
            <span className="font-medium text-fg">{r.name}</span>: {r.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function UploadPanel({ assessmentId }: { assessmentId: string }) {
  const upload = useUploadSubmissions(assessmentId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<UploadMode>('per_file');
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [clientRejected, setClientRejected] = useState<ClientRejection[]>([]);
  const [serverRejected, setServerRejected] = useState<RejectedUpload[]>([]);

  const take = (incoming: File[]): void => {
    const res = addFiles(files, incoming);
    setFiles(res.files);
    setClientRejected(res.rejected);
  };

  const onDrop = (e: DragEvent): void => {
    e.preventDefault();
    setDragging(false);
    if (upload.isPending) return;
    take(Array.from(e.dataTransfer.files));
  };

  const totalBytes = files.reduce((s, f) => s + f.size, 0);

  const submit = (): void => {
    setProgress(0);
    setServerRejected([]);
    upload.mutate(
      { files, fields: { mode, ...(mode === 'single' ? { studentName, studentId } : {}) }, onProgress: setProgress },
      {
        onSuccess: (res) => {
          setFiles([]);
          setStudentName('');
          setStudentId('');
          setServerRejected(res.rejected);
          if (res.submissions.length > 0) {
            toast.success(`${pluralize(res.submissions.length, 'paper')} uploaded`, 'Reading and grading has started.');
          }
          if (res.rejected.length > 0) {
            toast.error(`${pluralize(res.rejected.length, 'file')} could not be accepted`, 'See the list below the upload box.');
          }
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader title="Upload answer sheets" description={`PDF, JPG, PNG or WebP, up to ${formatBytes(UPLOAD_LIMITS.maxFileBytes)} each and ${UPLOAD_LIMITS.maxFilesPerRequest} files at a time.`} />
      <CardBody>
        <fieldset disabled={upload.isPending} className="mb-4">
          <legend className="sr-only">Upload mode</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {MODES.map((m) => (
              <label
                key={m.id}
                className={clsx(
                  'cursor-pointer rounded-lg border p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
                  mode === m.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-sunken',
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium text-fg">
                  <input type="radio" name="upload-mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="accent-[var(--accent)]" />
                  {m.title}
                </span>
                <span className="mt-1 block pl-6 text-xs text-fg-muted">{m.text}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {mode === 'single' && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Input label="Student name (optional)" value={studentName} maxLength={120} onChange={(e) => setStudentName(e.target.value)} disabled={upload.isPending} />
            <Input label="Student ID (optional)" value={studentId} maxLength={60} onChange={(e) => setStudentId(e.target.value)} disabled={upload.isPending} />
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={clsx(
            'flex flex-col items-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors',
            dragging ? 'border-accent bg-accent-soft' : 'border-line-strong',
          )}
        >
          <Upload className="mb-2 size-8 text-fg-subtle" aria-hidden />
          <p className="text-sm text-fg">
            Drag and drop files here, or{' '}
            <button type="button" className="font-medium text-accent underline-offset-2 hover:underline" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
              browse your computer
            </button>
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            accept={[...UPLOAD_LIMITS.acceptedExtensions, ...UPLOAD_LIMITS.acceptedMimeTypes].join(',')}
            aria-label="Choose answer sheet files"
            onChange={(e) => {
              take(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
        </div>

        <RejectionList title="These files were not added" items={clientRejected} onDismiss={() => setClientRejected([])} />
        <RejectionList
          title="The server did not accept these files"
          items={serverRejected.map((r) => ({ name: r.fileName, reason: r.reason }))}
          onDismiss={() => setServerRejected([])}
        />

        {files.length > 0 && (
          <div className="mt-4">
            <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {files.map((f) => (
                <li key={`${f.name}:${f.size}:${f.lastModified}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                  {f.type === 'application/pdf' ? <FileText className="size-4 shrink-0 text-fg-subtle" aria-hidden /> : <ImageIcon className="size-4 shrink-0 text-fg-subtle" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="shrink-0 text-xs text-fg-subtle tabular-nums">{formatBytes(f.size)}</span>
                  <IconButton label={`Remove ${f.name}`} className="size-6" disabled={upload.isPending} onClick={() => setFiles(files.filter((x) => x !== f))}>
                    <X className="size-4" aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>

            {upload.isPending && (
              <div className="mt-3" aria-live="polite">
                <ProgressBar value={Math.round(progress * 100)} max={100} label="Upload progress" />
                <p className="mt-1 text-xs text-fg-muted tabular-nums">
                  {progress < 1 ? `Uploading… ${Math.round(progress * 100)}%` : 'Upload complete. Registering papers…'}
                </p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg-muted tabular-nums">
                {pluralize(files.length, 'file')} · {formatBytes(totalBytes)}
                {mode === 'per_file' ? ` · ${pluralize(files.length, 'student paper')}` : ' · 1 student paper'}
              </p>
              <div className="flex gap-2">
                <Button variant="ghost" disabled={upload.isPending} onClick={() => setFiles([])}>
                  Clear
                </Button>
                <Button variant="primary" icon={<Upload className="size-4" aria-hidden />} loading={upload.isPending} onClick={submit}>
                  Upload and grade
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
