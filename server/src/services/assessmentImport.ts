import { type AssessmentImport, type ImportedQuestion, sumMarks } from '@gradewise/shared';
import { z } from 'zod';
import { getAiProvider } from '../ai';
import { labelKey } from '../pipeline/htr';
import type { ValidatedFile } from './uploads';

/**
 * Reads an assessment (questions, answer key, marks, marking points) from the teacher's question
 * paper and answer key. The AI only proposes a draft; `normaliseImport` checks it in code and turns
 * every problem into a visible issue, and the teacher confirms or corrects it before anything is saved.
 */

const LIMITS = { title: 160, subject: 120, text: 4000, answer: 8000, criterion: 600, notes: 2000, questions: 60, criteria: 20 };

/** What the model must return. Numbers use 0 for "not stated" (Gemini's structured output handles that more reliably than null). */
export const AiImportSchema = z.object({
  title: z.string().describe('Title of the examination as printed on the question paper, or "" if none.'),
  subject: z.string().describe('Subject as printed on the question paper, or "" if none.'),
  questions: z
    .array(
      z.object({
        label: z.string().describe('Question number exactly as printed, e.g. "1", "2(a)", "Q3".'),
        text: z.string().describe('The question, copied word for word from the question paper, including any options or sub-instructions, but without its question number and without its marks.'),
        maxMarks: z.number().describe('Marks for this question as printed on the question paper or answer key. 0 if neither states it. Never guess.'),
        modelAnswer: z.string().describe('The answer to this question, copied word for word from the answer key. "" if the key has no answer for it.'),
        criteria: z
          .array(
            z.object({
              description: z.string().describe('What the student must write or show to earn these marks.'),
              marks: z.number(),
            }),
          )
          .describe('Marking points for this question. Their marks should add up to maxMarks.'),
        criteriaSource: z
          .enum(['answer_key', 'suggested'])
          .describe('"answer_key" if the key itself states how the marks are split; "suggested" if you divided the answer into points and proposed the marks.'),
        gradingNotes: z.string().describe('Marking instructions from the key, e.g. "accept any two", alternative answers, "OR" choices. "" if none.'),
        questionPage: z.number().describe('1-based page of the question paper where the question is printed, 0 if unsure.'),
        answerPage: z.number().describe('1-based page of the answer key where its answer is, 0 if not found.'),
        issues: z.array(z.string()).describe('Anything unclear about this question: unreadable text, missing answer, marks that do not add up, ambiguous numbering.'),
      }),
    )
    .describe('Every question students must answer, in paper order. A sub-question with its own marks is its own question.'),
  warnings: z.array(z.string()).describe('Problems that concern the whole paper, e.g. internal choice ("attempt any four"), questions missing from the answer key, pages that could not be read.'),
});
export type AiImport = z.infer<typeof AiImportSchema>;

export const IMPORT_SYSTEM = `You read a teacher's examination question paper and the matching answer key, and return the assessment as structured data.

Rules:
- Return every question students must answer, in the order printed. A sub-question that has its own marks (e.g. 2(a), 2(b)) is a separate question. A question whose sub-parts share one mark total stays one question.
- Copy the question text and the answer word for word. Do not reword, correct, summarise or translate. Leave the question number and the marks out of the question text; they have their own fields.
- Take maxMarks only from what is printed (e.g. "[5]", "(5 marks)", "5M", a marks column, or the answer key). If neither document states the marks for a question, set maxMarks to 0. Never guess marks.
- If the answer key states how marks are split (e.g. "1 mark for the definition, 2 for an example"), copy that split as the criteria and set criteriaSource to "answer_key".
- Otherwise divide the key's answer into its distinct points and propose marks for each that add up to maxMarks, in steps of 0.5, and set criteriaSource to "suggested". Each point must come from the answer key; never add requirements that are not in it.
- If the answer key has no answer for a question, set modelAnswer to "" and say so in issues. Do not write an answer yourself.
- Put marking instructions from the key (alternative answers, "accept any two", "OR" choices) in gradingNotes.
- Report anything unclear in issues or warnings rather than guessing: unreadable text, numbering that differs between the two documents, internal choice, marks that do not add up.`;

/** "Q.1" → "1", "2(a)" → "2a", "Question 3 (b)" → "3b". Labels without a number are kept as written. */
export function cleanLabel(raw: string): string {
  const s = raw.trim();
  const m = /^(?:q(?:ue(?:s(?:tion)?)?)?|ans(?:wer)?)?\s*(?:no\.?)?\s*[.:)\-]?\s*(\d{1,3})\s*[.:)\-]?\s*(?:\(\s*([a-z]{1,4})\s*\)|([a-z]{1,4})(?=$|[\s.:)\-]))?/i.exec(s);
  if (!m) return s.slice(0, 12);
  return (m[1]! + (m[2] ?? m[3] ?? '').toLowerCase()).slice(0, 12);
}

/**
 * Question text without a leading copy of its number ("Q5.", "2(a)") or a trailing marks note
 * ("[5]", "(5 marks)"): both have their own fields, and in the text they would reach the grader as
 * part of the question.
 */
export function stripLabelAndMarks(text: string, label: string): string {
  let t = text.trim();
  const l = label.trim();
  if (l && t.toLowerCase().startsWith(l.toLowerCase())) t = t.slice(l.length).replace(/^[\s.:)\-]+/, '');
  t = t.replace(/^(?:q(?:ue(?:s(?:tion)?)?)?\s*\.?\s*)?\d{1,3}\s*(?:\(\s*[a-z]{1,4}\s*\))?\s*[.:)]\s+/i, '');
  t = t.replace(/\s*[[(]\s*\d+(?:\.\d+)?\s*(?:marks?|m)?\s*[\])]\s*$/i, '');
  return t.trim();
}

/** "(b)", "b)", "b." — a sub-question label without its question number. */
const SUB_ONLY = /^\(?\s*([a-z]{1,4})\s*[.)]?$/i;

const halfStep = (n: number): number => Math.round(n * 2) / 2;

function clip(value: string, max: number, what: string, issues: string[]): string {
  const v = value.trim();
  if (v.length <= max) return v;
  issues.push(`The ${what} was longer than ${max} characters and was cut. Check the end of it.`);
  return v.slice(0, max);
}

/**
 * Checks the model's draft and makes every problem visible. Nothing is silently repaired: where the
 * draft is changed (rounding, a missing split), an issue says so.
 */
export function normaliseImport(raw: AiImport): Omit<AssessmentImport, 'readBy'> {
  const warnings = [...new Set(raw.warnings.map((w) => w.trim()).filter(Boolean))];
  const usable = raw.questions.filter((q) => q.label.trim() || q.text.trim());
  if (usable.length > LIMITS.questions) {
    warnings.push(`The papers contain ${usable.length} questions; only the first ${LIMITS.questions} were kept.`);
  }
  if (usable.length === 0) warnings.push('No questions were found. Check that the question paper is the right file and is readable.');

  const seenKeys = new Map<string, string>();
  let parent: string | null = null;
  const questions: ImportedQuestion[] = usable.slice(0, LIMITS.questions).map((q) => {
    const issues = q.issues.map((i) => i.trim()).filter(Boolean);
    let label = cleanLabel(q.label) || '?';
    const sub = SUB_ONLY.exec(q.label.trim());
    if (sub && parent) {
      label = `${parent}${sub[1]!.toLowerCase()}`;
      issues.push(`Numbered ${label} because it follows question ${parent}. Check the number.`);
    }
    parent = /^\d+/.exec(label)?.[0] ?? parent;
    const key = labelKey(label);
    if (!key) issues.push(`"${label}" has no question number. Answers on student sheets are matched by number, so give it one.`);
    else if (seenKeys.has(key)) issues.push(`Question number ${label} is used twice (also by ${seenKeys.get(key)}). Give each question its own number.`);
    else seenKeys.set(key, label);

    const text = clip(stripLabelAndMarks(q.text, q.label), LIMITS.text, 'question text', issues);
    if (text.length < 3) issues.push('The question text was not found. Copy it from the question paper.');
    const modelAnswer = clip(q.modelAnswer, LIMITS.answer, 'answer', issues);
    if (!modelAnswer) {
      // Replaces the model's own wording of the same problem, so it is listed once.
      for (let i = issues.length - 1; i >= 0; i -= 1) if (/answer/i.test(issues[i]!) && /\b(no|missing|not found|absent)\b/i.test(issues[i]!)) issues.splice(i, 1);
      issues.push('No answer for this question was found in the answer key. Add the expected answer.');
    }

    let criteriaSource: ImportedQuestion['criteriaSource'] = q.criteriaSource;
    let criteria = q.criteria
      .slice(0, LIMITS.criteria)
      .map((c) => ({ description: clip(c.description, LIMITS.criterion, 'marking point', issues), marks: c.marks }))
      .filter((c) => c.description.length >= 3 && Number.isFinite(c.marks) && c.marks > 0);
    if (criteria.some((c) => halfStep(c.marks) !== c.marks)) {
      issues.push('Some marking-point marks were not in steps of 0.5 and were rounded. Check them.');
      criteria = criteria.map((c) => ({ ...c, marks: Math.max(0.5, halfStep(c.marks)) }));
    }

    let maxMarks: number | null = Number.isFinite(q.maxMarks) && q.maxMarks > 0 ? q.maxMarks : null;
    if (maxMarks !== null && halfStep(maxMarks) !== maxMarks) {
      issues.push(`The marks (${maxMarks}) were rounded to ${halfStep(maxMarks)}. Check them.`);
      maxMarks = halfStep(maxMarks);
    }
    const total = sumMarks(criteria.map((c) => c.marks));
    if (maxMarks === null) {
      if (criteriaSource === 'answer_key' && total > 0) {
        maxMarks = total;
        issues.push(`The papers do not state this question's marks; ${total} is the total of the answer key's marking points.`);
      } else {
        issues.push('Neither document states the marks for this question. Enter them.');
      }
    }
    if (criteria.length === 0 && maxMarks !== null) {
      criteria = [{ description: 'The answer matches the answer key.', marks: maxMarks }];
      criteriaSource = 'whole_answer';
      issues.push('No marking points were found, so one point covers the whole answer. Split it if partial marks are possible.');
    } else if (maxMarks !== null && criteria.length > 0 && sumMarks(criteria.map((c) => c.marks)) !== maxMarks) {
      issues.push(`The marking points add up to ${sumMarks(criteria.map((c) => c.marks))}, not ${maxMarks}. Adjust them.`);
    }

    const page = (n: number) => (Number.isInteger(n) && n > 0 ? n : null);
    return {
      label,
      text,
      maxMarks,
      modelAnswer,
      criteria,
      criteriaSource,
      gradingNotes: clip(q.gradingNotes, LIMITS.notes, 'marking notes', issues),
      questionPage: page(q.questionPage),
      answerPage: page(q.answerPage),
      issues: [...new Set(issues)],
    };
  });

  return {
    title: raw.title.trim().slice(0, LIMITS.title),
    subject: raw.subject.trim().slice(0, LIMITS.subject),
    questions,
    warnings,
  };
}

export async function importAssessment(questionPaper: ValidatedFile | null, answerKey: ValidatedFile): Promise<AssessmentImport> {
  const parts: Parameters<ReturnType<typeof getAiProvider>['generateStructured']>[0]['parts'] = questionPaper
    ? [
        { type: 'text', text: 'Document 1: the question paper.' },
        { type: 'file', mimeType: questionPaper.mimeType, data: questionPaper.data, name: questionPaper.originalName },
        { type: 'text', text: 'Document 2: the answer key.' },
        { type: 'file', mimeType: answerKey.mimeType, data: answerKey.data, name: answerKey.originalName },
      ]
    : [
        {
          type: 'text',
          text:
            "Only the answer key was provided; there is no separate question paper. Take each question's text and marks from the answer key itself. " +
            "If the key does not state a question's text, set text to '' and say so in issues. questionPage refers to the answer key.",
        },
        { type: 'file', mimeType: answerKey.mimeType, data: answerKey.data, name: answerKey.originalName },
      ];
  const result = await getAiProvider().generateStructured({
    task: 'extraction',
    system: IMPORT_SYSTEM,
    parts: [...parts, { type: 'text', text: 'Return the assessment as specified.' }],
    schema: AiImportSchema,
    temperature: 0,
  });
  return { ...normaliseImport(result.data), readBy: `${result.provider}:${result.model}` };
}
