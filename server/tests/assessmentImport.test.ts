import mongoose from 'mongoose';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiError, setAiProvider } from '../src/ai';
import type { AiProvider, StructuredRequest } from '../src/ai/types';
import { createApp } from '../src/app';
import { connectDb, disconnectDb } from '../src/db';
import { type AiImport, cleanLabel, normaliseImport, stripLabelAndMarks } from '../src/services/assessmentImport';

/**
 * Creating an assessment from a question paper and an answer key. The AI only proposes a draft;
 * these tests check that the code turns every problem in that draft into a visible issue, never
 * fixes marks silently, and that the route sends the documents it was given and saves nothing.
 */

const q = (over: Partial<AiImport['questions'][number]> = {}): AiImport['questions'][number] => ({
  label: '1',
  text: 'Define photosynthesis.',
  maxMarks: 2,
  modelAnswer: 'Plants make glucose from carbon dioxide and water using light.',
  criteria: [
    { description: 'Uses light energy', marks: 1 },
    { description: 'Glucose from carbon dioxide and water', marks: 1 },
  ],
  criteriaSource: 'answer_key',
  gradingNotes: '',
  questionPage: 1,
  answerPage: 1,
  issues: [],
  ...over,
});
const draft = (questions: AiImport['questions'], warnings: string[] = []): AiImport => ({ title: ' Biology test ', subject: 'Biology', questions, warnings });

describe('cleanLabel', () => {
  it.each([
    ['Q1', '1'],
    ['Q.2', '2'],
    ['2(a)', '2a'],
    ['Question 3 (b)', '3b'],
    ['4.', '4'],
    ['Ans 5', '5'],
    ['Q2. (a)', '2a'],
    ['2. (b)', '2b'],
    ['Q3 b)', '3b'],
    ['4 Define', '4'],
  ])('%s → %s', (raw, want) => expect(cleanLabel(raw)).toBe(want));
});

describe('stripLabelAndMarks', () => {
  it.each([
    ['Q5. Give two differences between arteries and veins. [5]', 'Q5', 'Give two differences between arteries and veins.'],
    ['2(a) What is the function of mitochondria? (1 mark)', '2(a)', 'What is the function of mitochondria?'],
    ["State Ohm's law. [5]", '4', "State Ohm's law."],
    ['Explain why 3 [x] matters', '3', 'Explain why 3 [x] matters'],
  ])('%s', (text, label, want) => expect(stripLabelAndMarks(text, label)).toBe(want));
});

describe('normaliseImport', () => {
  it('keeps a complete question as read, with no issues', () => {
    const out = normaliseImport(draft([q()]));
    expect(out.title).toBe('Biology test');
    expect(out.questions[0]).toMatchObject({ label: '1', maxMarks: 2, criteriaSource: 'answer_key', issues: [] });
  });

  it('never guesses missing marks: they stay empty and the teacher is asked', () => {
    const out = normaliseImport(draft([q({ maxMarks: 0, criteriaSource: 'suggested', criteria: [{ description: 'Uses light', marks: 1 }] })]));
    expect(out.questions[0]!.maxMarks).toBeNull();
    expect(out.questions[0]!.issues.join(' ')).toMatch(/Neither document states the marks/);
  });

  it('takes the total from the answer key breakdown when only the key gives marks, and says so', () => {
    const out = normaliseImport(draft([q({ maxMarks: 0 })]));
    expect(out.questions[0]!.maxMarks).toBe(2);
    expect(out.questions[0]!.issues.join(' ')).toMatch(/total of the answer key's marking points/);
  });

  it('flags marking points that do not add up instead of rescaling them', () => {
    const out = normaliseImport(draft([q({ maxMarks: 5 })]));
    expect(out.questions[0]!.criteria.map((c) => c.marks)).toEqual([1, 1]);
    expect(out.questions[0]!.issues.join(' ')).toMatch(/add up to 2, not 5/);
  });

  it('gives a question without marking points one whole-answer point and labels it as suggested', () => {
    const out = normaliseImport(draft([q({ criteria: [] })]));
    expect(out.questions[0]!.criteria).toEqual([{ description: 'The answer matches the answer key.', marks: 2 }]);
    expect(out.questions[0]!.criteriaSource).toBe('whole_answer');
    expect(out.questions[0]!.issues.join(' ')).toMatch(/Split it if partial marks/);
  });

  it('flags a missing answer, repeated numbers and labels without a number', () => {
    const out = normaliseImport(draft([q({ label: 'Q1' }), q({ label: '1', modelAnswer: '' }), q({ label: 'Section B' })]));
    expect(out.questions[1]!.issues.join(' ')).toMatch(/No answer for this question/);
    expect(out.questions[1]!.issues.join(' ')).toMatch(/used twice/);
    expect(out.questions[2]!.issues.join(' ')).toMatch(/has no question number/);
  });

  it('rounds marks to half steps only with an issue that says so', () => {
    const out = normaliseImport(draft([q({ maxMarks: 2.3, criteria: [{ description: 'Uses light energy', marks: 2.3 }] })]));
    expect(out.questions[0]!.maxMarks).toBe(2.5);
    expect(out.questions[0]!.issues.join(' ')).toMatch(/rounded/);
  });

  it('numbers a bare sub-question from the question before it, and says so', () => {
    const out = normaliseImport(draft([q({ label: 'Q2 (a)' }), q({ label: '(b)' })]));
    expect(out.questions.map((x) => x.label)).toEqual(['2a', '2b']);
    expect(out.questions[1]!.issues.join(' ')).toMatch(/Numbered 2b because it follows question 2/);
  });

  it('warns when nothing was found', () => {
    expect(normaliseImport(draft([])).warnings.join(' ')).toMatch(/No questions were found/);
  });
});

class FakeReader implements AiProvider {
  readonly name = 'fake-reader';
  readonly isMock = false;
  requests: StructuredRequest<unknown>[] = [];
  fail: AiError | null = null;
  async generateStructured<T>(req: StructuredRequest<T>) {
    this.requests.push(req as StructuredRequest<unknown>);
    if (this.fail) throw this.fail;
    return { data: req.schema.parse(draft([q({ label: 'Q1' }), q({ label: 'Q2', maxMarks: 0, criteria: [], criteriaSource: 'suggested' })], ['Attempt any one of Q1 and Q2.'])), provider: this.name, model: 'fake-1' };
  }
}

const app = createApp();
const H = { 'X-Requested-With': 'gradewise' };
const reader = new FakeReader();
const pdf = async (text: string) => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
};

beforeAll(async () => {
  setAiProvider(reader);
  await connectDb(process.env.MONGODB_URI);
  await mongoose.connection.dropDatabase();
});
afterAll(async () => {
  setAiProvider(null);
  await disconnectDb();
});

describe('POST /api/assessments/import', () => {
  it('reads both documents and returns a checked draft without saving anything', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').set(H).send({ name: 'Import Teacher', email: 'import@example.test', password: 'correct-horse-9' });
    const res = await agent
      .post('/api/assessments/import')
      .set(H)
      .attach('questionPaper', await pdf('Q1 Define photosynthesis. [2]'), 'paper.pdf')
      .attach('answerKey', await pdf('1. Plants make glucose...'), 'key.pdf');
    expect(res.status).toBe(200);
    expect(res.body.import.readBy).toBe('fake-reader:fake-1');
    expect(res.body.import.questions.map((x: { label: string }) => x.label)).toEqual(['1', '2']);
    expect(res.body.import.questions[1].maxMarks).toBeNull();
    expect(res.body.import.warnings).toEqual(['Attempt any one of Q1 and Q2.']);

    const sent = reader.requests.at(-1)!;
    expect(sent.task).toBe('extraction');
    expect(sent.parts.filter((p) => p.type === 'file').map((p) => (p as { name: string }).name)).toEqual(['paper.pdf', 'key.pdf']);
    expect((await agent.get('/api/assessments')).body.assessments).toHaveLength(0);
  });

  it('reads the questions from the answer key alone when there is no question paper', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').set(H).send({ email: 'import@example.test', password: 'correct-horse-9' });
    const res = await agent.post('/api/assessments/import').set(H).attach('answerKey', await pdf('Q1 Define photosynthesis. Ans: ...'), 'key.pdf');
    expect(res.status).toBe(200);
    const sent = reader.requests.at(-1)!;
    expect(sent.parts.filter((p) => p.type === 'file').map((p) => (p as { name: string }).name)).toEqual(['key.pdf']);
    expect(JSON.stringify(sent.parts)).toMatch(/Only the answer key was provided/);
    expect((await agent.get('/api/assessments')).body.assessments).toHaveLength(0);
  });

  it('needs the answer key, and a question paper that is a different file', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').set(H).send({ email: 'import@example.test', password: 'correct-horse-9' });
    const one = await pdf('Q1');
    const noKey = await agent.post('/api/assessments/import').set(H).attach('questionPaper', one, 'paper.pdf');
    expect(noKey.status).toBe(400);
    expect(JSON.stringify(noKey.body)).toMatch(/answer key/);
    const same = await agent.post('/api/assessments/import').set(H).attach('questionPaper', one, 'a.pdf').attach('answerKey', one, 'b.pdf');
    expect(same.status).toBe(400);
    expect(same.body.error?.message ?? same.body.message).toMatch(/same file/);
  });

  it('rejects files that are not PDFs or images, and requires sign-in', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').set(H).send({ email: 'import@example.test', password: 'correct-horse-9' });
    const bad = await agent.post('/api/assessments/import').set(H).attach('questionPaper', Buffer.from('hello'), 'paper.pdf').attach('answerKey', await pdf('k'), 'key.pdf');
    expect(bad.status).toBe(400);
    const anon = await request(app).post('/api/assessments/import').set(H).attach('questionPaper', await pdf('a'), 'a.pdf').attach('answerKey', await pdf('b'), 'b.pdf');
    expect(anon.status).toBe(401);
  });

  it('reports an AI failure as a message the teacher can act on', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').set(H).send({ email: 'import@example.test', password: 'correct-horse-9' });
    reader.fail = new AiError('invalid_output', 'bad json');
    const res = await agent.post('/api/assessments/import').set(H).attach('questionPaper', await pdf('a'), 'a.pdf').attach('answerKey', await pdf('b'), 'b.pdf');
    reader.fail = null;
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).toMatch(/could not read these papers/);
  });
});
