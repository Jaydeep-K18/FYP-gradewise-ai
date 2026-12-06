import { clsx } from 'clsx';
import { CircleAlert, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { Evaluation, ExtractedAnswer, Legibility, LabelMatch, Question, ReviewReason } from '@gradewise/shared';
import { MockBadge } from '@/components/domain/badges';
import { Badge } from '@/components/ui/Badge';
import type { BadgeTone } from '@/components/ui/Badge';
import { formatMarks, formatShare } from '@/lib/format';
import { segmentTranscript } from '@/lib/transcript';
import { AnswerTextEditor } from './AnswerTextEditor';

/** Below this agreement the two independent readings are shown side by side. Provisional. */
const LOW_AGREEMENT = 0.85;

const LEGIBILITY: Record<Legibility, { label: string; tone: BadgeTone }> = {
  clear: { label: 'Legible', tone: 'ok' },
  partly_legible: { label: 'Partly legible', tone: 'warn' },
  illegible: { label: 'Illegible', tone: 'danger' },
  blank: { label: 'Blank', tone: 'neutral' },
};

const LABEL_MATCH: Record<LabelMatch, { label: string; tone: BadgeTone }> = {
  explicit: { label: 'Question number written', tone: 'ok' },
  inferred: { label: 'Question number inferred', tone: 'warn' },
  missing: { label: 'Question number missing', tone: 'danger' },
};

/** How an answer was found when its question number was not read (HTR path). */
const LOCATED: Record<NonNullable<ExtractedAnswer['located']>['method'], string> = {
  question_copy: 'Found by copied question text',
  question_heading: 'Found by question heading',
  question_number: 'Question number partly read',
  number_and_wording: 'Written out of order',
  number_sequence: 'Placed by numbered run',
};

export function Transcript({ text, highlight }: { text: string; highlight: string | null }) {
  return (
    <p className="font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-fg">
      {segmentTranscript(text, highlight).map((seg, i) =>
        seg.kind === 'illegible' ? (
          <mark key={i} className="rounded bg-danger-soft px-1 font-semibold text-danger ring-1 ring-danger-line">
            {seg.text}
          </mark>
        ) : seg.kind === 'highlight' ? (
          <mark key={i} data-testid="evidence-highlight" className="rounded bg-[var(--highlight)] px-0.5 text-fg ring-1 ring-accent">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </p>
  );
}

export function QuestionBlock({ question, evaluation }: { question: Question | undefined; evaluation: Evaluation }) {
  return (
    <section aria-label="Question">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-base font-semibold text-fg">
          <span className="mr-2 inline-flex min-w-7 items-center justify-center rounded-md bg-sunken px-1.5 text-sm">Q{evaluation.questionLabel}</span>
          {question?.text ?? 'Question text unavailable'}
        </h2>
        <span className="shrink-0 rounded-md bg-sunken px-2 py-0.5 text-sm font-semibold tabular-nums text-fg">{formatMarks(evaluation.maxMarks)} marks</span>
      </div>
      {question && (
        <details className="mt-3 rounded-lg border border-line text-sm">
          <summary className="cursor-pointer px-3 py-2 font-medium text-fg-muted hover:text-fg">Answer key and rubric</summary>
          <div className="border-t border-line px-3 py-2">
            <p className="whitespace-pre-wrap text-fg-muted">{question.modelAnswer}</p>
            <ul className="mt-2 space-y-1">
              {question.criteria.map((c) => (
                <li key={c.id} className="flex justify-between gap-3 text-fg-muted">
                  <span>{c.description}</span>
                  <span className="tabular-nums text-fg">{formatMarks(c.marks)}</span>
                </li>
              ))}
            </ul>
            {question.gradingNotes && (
              <p className="mt-2 text-fg-muted">
                <span className="font-medium text-fg">Grading notes:</span> {question.gradingNotes}
              </p>
            )}
          </div>
        </details>
      )}
    </section>
  );
}

export function AnswerSection({
  answer,
  isMock,
  reasons,
  highlight,
  unassignedText = '',
  evaluation,
}: {
  answer: ExtractedAnswer | undefined;
  /** When given, the teacher can type or correct the answer text (before deciding). */
  evaluation?: Evaluation;
  isMock: boolean;
  reasons: ReviewReason[];
  highlight: string | null;
  /** Writing on the paper that was read but not matched to any question. */
  unassignedText?: string;
}) {
  if (!answer) {
    return (
      <section aria-label="Student answer">
        <h3 className="mb-2 text-sm font-semibold text-fg">Student's answer</h3>
        <p className="rounded-lg border border-dashed border-line-strong p-4 text-sm text-fg-muted">
          No transcription is available for this question. Check the scan on the left and enter marks yourself.
        </p>
        {evaluation && <AnswerTextEditor evaluation={evaluation} answer={answer} />}
      </section>
    );
  }
  const readsDiffer =
    answer.secondReadText !== null &&
    ((answer.readAgreement !== null && answer.readAgreement < LOW_AGREEMENT) || reasons.some((r) => r.code === 'EXTRACTION_READS_DISAGREE'));
  const leg = LEGIBILITY[answer.legibility];
  const label = answer.located?.numberRead
    ? { label: `Number read as ${answer.located.numberRead}`, tone: 'danger' as BadgeTone }
    : answer.located
      ? { label: LOCATED[answer.located.method], tone: 'warn' as BadgeTone }
      : LABEL_MATCH[answer.labelMatch];

  return (
    <section aria-label="Student answer">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <h3 className="mr-1 text-sm font-semibold text-fg">
          Student's answer{' '}
          <span className="font-normal text-fg-muted">
            {answer.corrected
              ? `(typed by ${answer.corrected.byName || 'the teacher'})`
              : answer.recognition?.engine === 'htr'
                ? '(read by the GradeWise handwriting model)'
                : '(AI transcription)'}
          </span>
        </h3>
        {answer.found ? <Badge tone={leg.tone}>{leg.label}</Badge> : <Badge tone="danger">Not located</Badge>}
        {answer.corrected ? <Badge tone="ok">Text typed by teacher</Badge> : answer.found && <Badge tone={label.tone}>{label.label}</Badge>}
        {answer.illegibleSpans > 0 && <Badge tone="danger">{answer.illegibleSpans} unreadable {answer.illegibleSpans === 1 ? 'span' : 'spans'}</Badge>}
        {isMock && <MockBadge />}
      </div>

      {!answer.found ? (
        <div className="space-y-2">
          <p className="rounded-lg border border-warn-line bg-warn-soft p-3 text-sm text-warn">
            No answer to this question was located on the paper. This does not mean it was left blank: the reader may have missed the question
            number. Check the scan, and the unmatched writing below, before deciding.
          </p>
          {unassignedText.trim() && (
            <details className="rounded-lg border border-line text-sm">
              <summary className="cursor-pointer px-3 py-2 font-medium text-fg-muted hover:text-fg">
                Writing on this paper not matched to any question ({unassignedText.trim().split('\n').length} lines)
              </summary>
              <div className="max-h-72 overflow-y-auto border-t border-line bg-sunken/60 p-3">
                <Transcript text={unassignedText.trim()} highlight={null} />
              </div>
            </details>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-line bg-sunken/60 p-3">
          {answer.text.trim() ? <Transcript text={answer.text} highlight={highlight} /> : <p className="text-sm text-fg-subtle italic">The transcription is empty.</p>}
        </div>
      )}
      {answer.corrected && (
        <details className="mt-2 rounded-lg border border-line text-sm">
          <summary className="cursor-pointer px-3 py-2 font-medium text-fg-muted hover:text-fg">What the handwriting reader had read</summary>
          <div className="border-t border-line bg-sunken/60 p-3">
            {answer.corrected.machineText.trim() ? (
              <Transcript text={answer.corrected.machineText} highlight={null} />
            ) : (
              <p className="text-sm text-fg-subtle italic">Nothing: the answer had not been read.</p>
            )}
          </div>
        </details>
      )}
      {evaluation && <AnswerTextEditor evaluation={evaluation} answer={answer} />}

      {readsDiffer && answer.secondReadText !== null && (
        <div role="note" className="mt-3 rounded-lg border border-warn-line bg-warn-soft p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-warn">
            <TriangleAlert className="size-4" aria-hidden />
            Two readings of the handwriting differ
            {answer.readAgreement !== null && <span className="font-normal"> (similarity {formatShare(answer.readAgreement)})</span>}
          </p>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <div className="rounded-md border border-line bg-surface p-2">
              <p className="mb-1 text-xs font-medium text-fg-muted">First reading (shown above)</p>
              <Transcript text={answer.text} highlight={null} />
            </div>
            <div className="rounded-md border border-line bg-surface p-2">
              <p className="mb-1 text-xs font-medium text-fg-muted">Second reading</p>
              <Transcript text={answer.secondReadText} highlight={null} />
            </div>
          </div>
        </div>
      )}
      {answer.recognition?.engine === 'htr' && answer.lines && answer.lines.length > 0 && <RecognizedLines answer={answer} />}
      {answer.notes && <p className="mt-2 text-xs text-fg-muted">Reader's note: {answer.notes}</p>}
    </section>
  );
}

/** Line-by-line output of the HTR model with its confidence, so the teacher can check uncertain lines against the scan. */
function RecognizedLines({ answer }: { answer: ExtractedAnswer }) {
  const lines = answer.lines ?? [];
  const rec = answer.recognition;
  const low = lines.filter((l) => l.lowConfidence).length;
  return (
    <details className="mt-3 rounded-lg border border-line text-sm" open={low > 0}>
      <summary className="cursor-pointer px-3 py-2 font-medium text-fg-muted hover:text-fg">
        Recognised lines ({lines.length}){low > 0 && <span className="ml-1 text-warn">· {low} uncertain, outlined in amber on the scan</span>}
      </summary>
      <ol className="divide-y divide-line border-t border-line">
        {lines.map((l, i) => (
          <li key={i} className={clsx('flex items-start gap-3 px-3 py-1.5', l.lowConfidence && 'bg-warn-soft')}>
            <span className="w-10 shrink-0 pt-0.5 text-xs text-fg-subtle tabular-nums">p{l.page}</span>
            <span
              className={clsx('min-w-0 flex-1 font-mono text-[13px] break-words', l.lowConfidence ? 'text-warn' : 'text-fg')}
              title={l.model ? `Read by ${l.model}` : undefined}
            >
              {l.text || '∅'}
            </span>
            {l.confidence !== null && (
              <span
                className={clsx('shrink-0 text-xs tabular-nums', l.lowConfidence ? 'font-semibold text-warn' : 'text-fg-subtle')}
                title={rec?.calibrated ? 'Estimated chance that the line was read correctly (calibrated on one handwriting dataset)' : 'Recogniser confidence (not calibrated)'}
              >
                {l.confidence.toFixed(2)}
              </span>
            )}
          </li>
        ))}
      </ol>
      <p className="border-t border-line px-3 py-1.5 text-xs text-fg-subtle">
        Model {rec?.model}.{' '}
        {rec?.calibrated
          ? 'Confidence was calibrated on held-out lines of one handwriting dataset; on a different dataset it was over-confident, so treat it as a guide and check uncertain lines on the scan.'
          : 'Confidence is not calibrated yet; treat it as a ranking, not a probability.'}
      </p>
    </details>
  );
}

const STAGES: { id: ReviewReason['stage']; title: string }[] = [
  { id: 'extraction', title: 'Reading the handwriting' },
  { id: 'grading', title: 'Grading' },
  { id: 'system', title: 'System' },
];

export function ReasonsSection({ reasons }: { reasons: ReviewReason[] }) {
  if (reasons.length === 0) {
    return <p className="text-sm text-fg-muted">No uncertainty flags were raised for this answer. It is still only a suggestion until you approve it.</p>;
  }
  return (
    <section aria-label="Why this needs a look">
      <h3 className="mb-2 text-sm font-semibold text-fg">Why this needs a look</h3>
      <div className="space-y-3">
        {STAGES.map((stage) => {
          const items = reasons.filter((r) => r.stage === stage.id);
          if (items.length === 0) return null;
          return (
            <div key={stage.id}>
              <p className="mb-1 text-xs font-medium tracking-wide text-fg-subtle uppercase">{stage.title}</p>
              <ul className="space-y-1.5">
                {items.map((r, i) => (
                  <li
                    key={`${r.code}-${i}`}
                    className={clsx(
                      'flex items-start gap-2 rounded-lg border px-3 py-2 text-sm',
                      r.level === 'required' ? 'border-danger-line bg-danger-soft text-danger' : 'border-warn-line bg-warn-soft text-warn',
                    )}
                  >
                    {r.level === 'required' ? <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
                    <span>
                      <span className="font-semibold">{r.level === 'required' ? 'Required: ' : 'Recommended: '}</span>
                      {r.message}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
