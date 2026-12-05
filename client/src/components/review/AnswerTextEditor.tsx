import { PencilLine } from 'lucide-react';
import { useState } from 'react';
import type { Evaluation, ExtractedAnswer } from '@gradewise/shared';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Field';
import { errorMessage } from '@/lib/api';
import { useCorrectAnswerText } from '@/lib/queries';
import { toast } from '@/lib/toastStore';
import { formatMarks } from '@/lib/format';

/**
 * Lets the teacher type the answer (when it was not read, or not readable in this script) or correct a
 * misreading. The AI then suggests marks for the teacher's text. Allowed only before a decision.
 */
export function AnswerTextEditor({ evaluation, answer }: { evaluation: Evaluation; answer: ExtractedAnswer | undefined }) {
  const correct = useCorrectAnswerText();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (evaluation.decision.status !== 'pending') return null;

  const typeIn = !answer?.found;
  const start = (): void => {
    setError(null);
    setDraft(answer?.found ? answer.text : '');
  };
  const save = (): void => {
    if (draft === null) return;
    if (!draft.trim()) {
      setError('Type the answer text. If the student left this question blank, record 0 marks with Edit marks instead.');
      return;
    }
    correct.mutate(
      { id: evaluation.id, input: { text: draft } },
      {
        onSuccess: (res) => {
          setDraft(null);
          const ai = res.evaluation.ai;
          toast.success(
            `Q${res.evaluation.questionLabel}: answer text saved`,
            ai.status === 'ok' ? `New AI suggestion: ${formatMarks(ai.suggestedMarks)} / ${formatMarks(res.evaluation.maxMarks)}` : 'The AI could not suggest marks for it; record your own.',
          );
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  };

  if (draft === null) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" icon={<PencilLine className="size-4" aria-hidden />} onClick={start}>
          {typeIn ? 'Type the answer in' : 'Correct the text'}
        </Button>
        <span className="text-xs text-fg-subtle">
          {typeIn ? 'Read it on the scan and type it to get an AI suggestion.' : 'Fix misread words; the AI then suggests marks for your text.'}
        </span>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-accent bg-accent-soft/40 p-3">
      <Textarea
        label={typeIn ? "Type the student's answer as written" : "Correct the student's answer"}
        hint="Write what the student wrote, including mistakes. Use [illegible] for words you cannot read. The AI re-grades this question from your text."
        rows={Math.min(14, Math.max(4, draft.split('\n').length + 1))}
        value={draft}
        maxLength={8000}
        error={error ?? undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(null);
        }}
        className="font-mono text-[13px]"
        autoFocus
      />
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setDraft(null)} disabled={correct.isPending}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" loading={correct.isPending} onClick={save}>
          Save and re-grade
        </Button>
      </div>
    </div>
  );
}
