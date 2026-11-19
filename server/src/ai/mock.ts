import type { AiProvider, StructuredRequest, StructuredResult } from './types';
import { AiError } from './types';

/**
 * Mock provider for UI and integration work without network access or quota.
 *
 * It does NOT read the uploaded paper and does NOT evaluate anything. Its
 * output is deterministic filler, flagged `isMock` end to end and routed to
 * "required" review with a MOCK_PROVIDER reason, so it can never be mistaken
 * for a genuine AI evaluation.
 */
export class MockProvider implements AiProvider {
  readonly name = 'mock';
  readonly isMock = true;

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const text = request.parts.map((p) => (p.type === 'text' ? p.text : '')).join('\n');
    let data: unknown;
    if (request.task === 'extraction' || request.task === 'second_read') {
      const m = /<questions_json>([\s\S]*?)<\/questions_json>/.exec(text);
      const questions = (m ? JSON.parse(m[1] ?? '[]') : []) as { questionRef: string; numberOnPaper: string }[];
      const answerText = (q: { numberOnPaper: string }, i: number) =>
        i % 4 === 3
          ? `MOCK transcription for question ${q.numberOnPaper} with an [illegible] part.`
          : `MOCK transcription for question ${q.numberOnPaper}. This text was not read from the paper.`;
      if (request.task === 'second_read') {
        data = { answers: questions.map((q, i) => ({ questionRef: q.questionRef, text: answerText(q, i) })) };
      } else {
        data = {
          studentName: '',
          studentId: '',
          pages: [{ page: 1, quality: 'good', issues: [] }],
          answers: questions.map((q, i) => ({
            questionRef: q.questionRef,
            found: i % 5 !== 4,
            text: i % 5 !== 4 ? answerText(q, i) : '',
            pages: [1],
            regions: [{ page: 1, box: [100 + i * 120, 80, 200 + i * 120, 920] }],
            legibility: i % 5 === 4 ? 'blank' : i % 4 === 3 ? 'partly_legible' : 'clear',
            labelMatch: i % 5 === 4 ? 'missing' : 'explicit',
            notes: 'Mock data',
          })),
          unassignedText: '',
        };
      }
    } else {
      const blocks = [...text.matchAll(/<question_json>([\s\S]*?)<\/question_json>\s*<student_answer[^>]*>\n([\s\S]*?)\n<\/student_answer>/g)];
      data = {
        results: blocks.map((b) => {
          const meta = JSON.parse(b[1] ?? '{}') as { questionRef: string; rubric: { criterionRef: string; maxMarks: number }[] };
          const answer = b[2] ?? '';
          const quote = answer.split(/\s+/).slice(0, 4).join(' ');
          return {
            questionRef: meta.questionRef,
            criteria: meta.rubric.map((c, j) => ({
              criterionRef: c.criterionRef,
              verdict: j % 2 === 0 ? 'met' : 'not_met',
              awardedMarks: j % 2 === 0 ? c.maxMarks : 0,
              evidence: j % 2 === 0 ? [quote] : [],
              explanation: 'Mock explanation — no real evaluation was performed.',
            })),
            summary: 'Mock summary — no real evaluation was performed.',
            confidence: 'medium',
          };
        }),
      };
    }
    const parsed = request.schema.safeParse(data);
    if (!parsed.success) throw new AiError('invalid_output', 'Mock provider produced invalid output');
    return { data: parsed.data, provider: this.name, model: 'mock-v1' };
  }
}
