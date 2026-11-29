import type { AssessmentImport } from '@gradewise/shared';
import { UPLOAD_LIMITS } from '@gradewise/shared';
import { clsx } from 'clsx';
import { BookOpenCheck, FileQuestion, FileText, ImageIcon, ScanText, X } from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ApiRequestError, errorMessage, importAssessmentFiles, type UploadHandle } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { useHealth } from '@/lib/queries';
import { checkFile } from '@/lib/uploads';

export interface ImportedPapers {
  questionPaper: File;
  answerKey: File;
}

type Phase = { name: 'choose' } | { name: 'uploading'; fraction: number } | { name: 'reading'; since: number };

const ACCEPT = [...UPLOAD_LIMITS.acceptedExtensions, ...UPLOAD_LIMITS.acceptedMimeTypes].join(',');

function FileSlot({
  title,
  hint,
  icon,
  file,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  icon: ReactNode;
  file: File | null;
  disabled: boolean;
  onChange: (file: File | null, problem: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const take = (f: File | undefined): void => {
    if (!f) return;
    const problem = checkFile(f);
    onChange(problem ? null : f, problem ? `${f.name}: ${problem}` : null);
  };
  const onDrop = (e: DragEvent): void => {
    e.preventDefault();
    setDragging(false);
    if (!disabled) take(e.dataTransfer.files[0]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={clsx(
        'flex min-h-48 flex-col rounded-xl border-2 border-dashed p-5 transition-colors',
        dragging ? 'border-accent bg-accent-soft' : file ? 'border-ok-line bg-ok-soft/40' : 'border-line-strong bg-surface',
      )}
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">{icon}</span>
        <div className="min-w-0">
          <h3 className="font-semibold text-fg">{title}</h3>
          <p className="text-sm text-fg-muted">{hint}</p>
        </div>
      </div>
      <div className="mt-auto pt-4">
        {file ? (
          <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
            {file.type === 'application/pdf' ? <FileText className="size-4 shrink-0 text-fg-subtle" aria-hidden /> : <ImageIcon className="size-4 shrink-0 text-fg-subtle" aria-hidden />}
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="shrink-0 text-xs text-fg-subtle tabular-nums">{formatBytes(file.size)}</span>
            <IconButton label={`Remove ${file.name}`} className="size-6" disabled={disabled} onClick={() => onChange(null, null)}>
              <X className="size-3.5" aria-hidden />
            </IconButton>
          </div>
        ) : (
          <p className="text-sm text-fg">
            Drop a PDF or photo here, or{' '}
            <button type="button" className="font-medium text-accent underline-offset-2 hover:underline" disabled={disabled} onClick={() => input.current?.click()}>
              browse
            </button>
          </p>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept={ACCEPT}
          aria-label={`Choose the ${title.toLowerCase()}`}
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{Math.max(0, Math.round((now - since) / 1000))} s</span>;
}

/** Step 1 of a new assessment: the teacher uploads the question paper and the answer key; the AI reads them. */
export function ImportPapers({ onRead }: { onRead: (result: AssessmentImport, papers: ImportedPapers) => void }) {
  const health = useHealth();
  const [questionPaper, setQuestionPaper] = useState<File | null>(null);
  const [answerKey, setAnswerKey] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'choose' });
  const [error, setError] = useState<string | null>(null);
  const handle = useRef<UploadHandle<unknown> | null>(null);
  useEffect(() => () => handle.current?.abort(), []);

  const busy = phase.name !== 'choose';
  const aiMissing = health.data?.aiConfigured === false;

  const start = (): void => {
    if (!questionPaper || !answerKey) return;
    setError(null);
    setPhase({ name: 'uploading', fraction: 0 });
    const h = importAssessmentFiles(questionPaper, answerKey, (fraction) =>
      setPhase(fraction >= 1 ? { name: 'reading', since: Date.now() } : { name: 'uploading', fraction }),
    );
    handle.current = h as UploadHandle<unknown>;
    h.promise
      .then((res) => onRead(res.import, { questionPaper, answerKey }))
      .catch((e: unknown) => {
        setPhase({ name: 'choose' });
        if (e instanceof ApiRequestError && e.code === 'ABORTED') return;
        setError(errorMessage(e));
      })
      .finally(() => {
        handle.current = null;
      });
  };

  const slot = (setter: (f: File | null) => void) => (f: File | null, problem: string | null) => {
    setter(f);
    setError(problem);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <FileSlot
          title="Question paper"
          hint="The paper the students answered."
          icon={<FileQuestion className="size-5" aria-hidden />}
          file={questionPaper}
          disabled={busy}
          onChange={slot(setQuestionPaper)}
        />
        <FileSlot
          title="Answer key"
          hint="Model answers, with the marking scheme if you have one."
          icon={<BookOpenCheck className="size-5" aria-hidden />}
          file={answerKey}
          disabled={busy}
          onChange={slot(setAnswerKey)}
        />
      </div>

      {aiMissing && (
        <p role="alert" className="rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-sm text-fg">
          Reading papers needs the AI to be set up: add <code className="font-mono">GEMINI_API_KEY</code> to <code className="font-mono">server/.env</code> and restart the server.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      <Card>
        <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-sm text-fg-muted" aria-live="polite">
            {phase.name === 'choose' && (
              <p>
                The AI reads the questions, the answers and the marks from both documents. You check and correct everything before the assessment is created. Nothing is saved until
                then.
              </p>
            )}
            {phase.name === 'uploading' && (
              <div className="space-y-2">
                <p>Uploading the papers…</p>
                <ProgressBar value={Math.round(phase.fraction * 100)} max={100} label="Upload progress" />
              </div>
            )}
            {phase.name === 'reading' && (
              <p className="flex items-center gap-2">
                <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden />
                Reading the questions, answers and marks… <Elapsed since={phase.since} /> (usually 20–60 s)
              </p>
            )}
          </div>
          {busy ? (
            <Button onClick={() => handle.current?.abort()}>Cancel</Button>
          ) : (
            <Button variant="primary" icon={<ScanText className="size-4" aria-hidden />} disabled={!questionPaper || !answerKey || aiMissing} onClick={start}>
              Read the papers
            </Button>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
