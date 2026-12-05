/**
 * Grading experiments with the configured AI provider (local development only).
 *
 *   npx tsx scripts/eval-grading.ts multilingual
 *       Constructed typed answers (scripts/fixtures/multilingual-typed-answers.json) in English, Hindi,
 *       Marathi, Gujarati and Hindi-English code-mix, graded against an English rubric one question per
 *       call — the path a teacher-typed answer takes. Do the marks depend on the language? Are the
 *       evidence quotes verbatim in the answer's own script?
 *
 *   npx tsx scripts/eval-grading.ts batching <submissionId> [<submissionId> ...]
 *       The stored readings of real papers graded one question per call vs six per call (production),
 *       plus a repeat of six per call to measure how much marks move between identical requests.
 *       Reads the dev database; writes nothing to it.
 *
 * Every run uses temperature 0 and a single grading run per question, to keep the API calls few.
 * Writes a JSON report to htr/results/grading/ (gitignored).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ExtractedAnswer, PageQuality } from '@gradewise/shared';
import { Types } from 'mongoose';
import { getAiProvider } from '../src/ai';
import { AiError } from '../src/ai/types';
import { repoRoot } from '../src/config';
import { connectDb, disconnectDb } from '../src/db';
import { Assessment, type IQuestion, Submission } from '../src/models';
import { gradeAnswers, type GradedQuestion, type GradingItem } from '../src/pipeline/grade';

const provider = getAiProvider();
if (provider.isMock || provider.name !== 'gemini') throw new Error(`Set AI_PROVIDER=gemini with a key in server/.env (provider is "${provider.name}")`);
const outDir = path.join(repoRoot, 'htr', 'results', 'grading');
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function groupBy<T>(xs: T[], key: (x: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const x of xs) (out[key(x)] ??= []).push(x);
  return out;
}
let calls = 0;

/** gradeAnswers with patience for free-tier quota: waits and retries when every model is rate limited. */
async function grade(items: GradingItem[], perCall: number, pageQuality: PageQuality[] = []): Promise<Map<string, GradedQuestion>> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      calls += Math.ceil(items.length / perCall);
      return await gradeAnswers(provider, items, pageQuality, { runs: 1, questionsPerCall: perCall });
    } catch (err) {
      if (!(err instanceof AiError) || !err.retryable || attempt >= 6) throw err;
      const wait = Math.min(120_000, err.retryAfterMs ?? 30_000) + 2_000;
      console.log(`  ${err.kind}; waiting ${Math.round(wait / 1000)} s (attempt ${attempt})`);
      await sleep(wait);
    }
  }
}

const typed = (questionId: string, text: string): ExtractedAnswer => ({
  questionId,
  found: true,
  text,
  pages: [],
  regions: [],
  legibility: 'clear',
  labelMatch: 'explicit',
  illegibleSpans: 0,
  notes: '',
  readAgreement: null,
  secondReadText: null,
  recognition: { engine: 'teacher', model: 'teacher', meanConfidence: null, minConfidence: null, lowConfidenceLines: 0, calibrated: false },
});

function summarise(g: GradedQuestion) {
  const quotes = g.ai.criteria.flatMap((c) => c.evidence);
  return {
    status: g.ai.status,
    marks: g.ai.suggestedMarks,
    verdicts: g.ai.criteria.map((c) => c.verdict),
    criterionMarks: g.ai.criteria.map((c) => c.awardedMarks),
    quotes: quotes.length,
    verifiedQuotes: quotes.filter((q) => q.verified).length,
    unverified: quotes.filter((q) => !q.verified).map((q) => q.quote),
    level: g.review.level,
    reasons: g.review.reasons.map((r) => r.code),
    model: g.ai.runs?.[0]?.modelVersion ?? g.ai.model,
    error: g.ai.error,
  };
}

async function multilingual() {
  const fixture = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'multilingual-typed-answers.json'), 'utf8')) as {
    questions: { key: string; label: string; text: string; maxMarks: number; modelAnswer: string; gradingNotes: string; criteria: { description: string; marks: number }[] }[];
    answers: { question: string; variant: string; intended: number; text: Record<string, string> }[];
  };
  const questions = new Map(
    fixture.questions.map((q) => [
      q.key,
      { ...q, _id: new Types.ObjectId(), criteria: q.criteria.map((c) => ({ ...c, _id: new Types.ObjectId() })) } as unknown as IQuestion,
    ]),
  );
  const rows: ({ question: string; variant: string; lang: string; intended: number } & ReturnType<typeof summarise>)[] = [];
  for (const a of fixture.answers) {
    const question = questions.get(a.question)!;
    for (const [lang, text] of Object.entries(a.text)) {
      const graded = await grade([{ question, answer: typed(String(question._id), text) }], 1);
      const r = summarise(graded.get(String(question._id))!);
      rows.push({ question: a.question, variant: a.variant, lang, intended: a.intended, ...r });
      console.log(`${a.question.padEnd(7)} ${a.variant.padEnd(8)} ${lang.padEnd(6)} intended ${a.intended} -> ${r.marks ?? '—'}  quotes ${r.verifiedQuotes}/${r.quotes} verified  ${r.level}${r.unverified.length ? `  UNVERIFIED: ${r.unverified.join(' | ')}` : ''}`);
    }
  }
  const byLang = groupBy(rows, (r) => r.lang);
  const summary = Object.fromEntries(
    Object.entries(byLang).map(([lang, rs]) => {
      const ok = rs!.filter((r) => r.marks !== null);
      return [
        lang,
        {
          answers: rs!.length,
          graded: ok.length,
          exactToIntended: ok.filter((r) => r.marks === r.intended).length,
          meanAbsErrorToIntended: ok.length ? ok.reduce((s, r) => s + Math.abs((r.marks ?? 0) - r.intended), 0) / ok.length : null,
          quotes: rs!.reduce((s, r) => s + r.quotes, 0),
          verifiedQuotes: rs!.reduce((s, r) => s + r.verifiedQuotes, 0),
          levels: Object.fromEntries(Object.entries(groupBy(rs!, (r) => r.level)).map(([k, v]) => [k, v.length])),
        },
      ];
    }),
  );
  // Same content, different language: do the marks agree with the English answer?
  const sameAsEnglish = Object.fromEntries(
    Object.keys(byLang)
      .filter((l) => l !== 'en')
      .map((lang) => {
        const pairs = rows.filter((r) => r.lang === lang).map((r) => [r, rows.find((e) => e.lang === 'en' && e.question === r.question && e.variant === r.variant)!] as const);
        return [lang, { pairs: pairs.length, sameMarks: pairs.filter(([r, e]) => r.marks === e.marks).length }];
      }),
  );
  console.log(JSON.stringify({ summary, sameAsEnglish }, null, 1));
  const file = path.join(outDir, `multilingual-${stamp}.json`);
  writeFileSync(file, JSON.stringify({ kind: 'multilingual', provider: provider.name, calls, perCall: 1, temperature: 0, summary, sameAsEnglish, rows }, null, 1));
  console.log(`report: ${file}  (${calls} grading calls)`);
}

async function batching(submissionIds: string[]) {
  if (submissionIds.length === 0) throw new Error('usage: eval-grading.ts batching <submissionId> [...]');
  await connectDb(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27027/gradewise', 10_000);
  type Summary = ReturnType<typeof summarise>;
  const rows: { paper: string; question: string; maxMarks: number; one: Summary; six: Summary; sixRepeat: Summary }[] = [];
  const timing: Record<string, number> = { one: 0, six: 0, sixRepeat: 0 };
  try {
    for (const id of submissionIds) {
      const submission = await Submission.findById(id).lean();
      if (!submission?.extraction) throw new Error(`Paper ${id} has no stored reading`);
      const assessment = await Assessment.findById(submission.assessment);
      if (!assessment) throw new Error(`Assessment of paper ${id} not found`);
      const items: GradingItem[] = [];
      for (const question of assessment.questions) {
        const answer = submission.extraction.answers.find((a) => a.questionId === String(question._id));
        // Only answers that production actually sends to the AI.
        if (answer?.found && answer.legibility !== 'illegible' && answer.text.trim()) items.push({ question, answer });
      }
      console.log(`paper ${id}: ${items.length} answers sent to the AI`);
      const run = async (perCall: number, key: string) => {
        const t = Date.now();
        const g = await grade(items, perCall, submission.extraction!.pageQuality);
        timing[key]! += Date.now() - t;
        return g;
      };
      const one = await run(1, 'one');
      const six = await run(6, 'six');
      const sixRepeat = await run(6, 'sixRepeat');
      for (const { question } of items) {
        const k = String(question._id);
        const [a, b, c] = [one, six, sixRepeat].map((m) => summarise(m.get(k)!));
        rows.push({ paper: id, question: question.label, maxMarks: question.maxMarks, one: a!, six: b!, sixRepeat: c! });
        console.log(`  Q${question.label.padEnd(3)} /${question.maxMarks}: 1-per-call ${a!.marks ?? '—'}  6-per-call ${b!.marks ?? '—'}  repeat ${c!.marks ?? '—'}`);
      }
    }
  } finally {
    await disconnectDb();
  }
  const compare = (x: 'one' | 'six' | 'sixRepeat', y: 'one' | 'six' | 'sixRepeat') => {
    const both = rows.filter((r) => r[x].marks !== null && r[y].marks !== null);
    const crit = both.flatMap((r) => r[x].criterionMarks.map((m, i) => m === r[y].criterionMarks[i]));
    return {
      n: both.length,
      exact: both.filter((r) => r[x].marks === r[y].marks).length,
      meanAbsDiff: both.length ? both.reduce((s, r) => s + Math.abs(r[x].marks! - r[y].marks!), 0) / both.length : null,
      maxAbsDiff: Math.max(0, ...both.map((r) => Math.abs(r[x].marks! - r[y].marks!))),
      criteria: crit.length,
      criteriaSameMarks: crit.filter(Boolean).length,
      totalMarks: { [x]: both.reduce((s, r) => s + r[x].marks!, 0), [y]: both.reduce((s, r) => s + r[y].marks!, 0) },
    };
  };
  const ev = (k: 'one' | 'six' | 'sixRepeat') => ({
    failed: rows.filter((r) => r[k].status !== 'ok').length,
    quotes: rows.reduce((s, r) => s + r[k].quotes, 0),
    verified: rows.reduce((s, r) => s + r[k].verifiedQuotes, 0),
    required: rows.filter((r) => r[k].level === 'required').length,
  });
  const summary = {
    oneVsSix: compare('one', 'six'),
    sixVsRepeat: compare('six', 'sixRepeat'),
    oneVsRepeat: compare('one', 'sixRepeat'),
    evidence: { one: ev('one'), six: ev('six'), sixRepeat: ev('sixRepeat') },
    seconds: Object.fromEntries(Object.entries(timing).map(([k, v]) => [k, Math.round(v / 100) / 10])),
  };
  console.log(JSON.stringify(summary, null, 1));
  const file = path.join(outDir, `batching-${stamp}.json`);
  writeFileSync(file, JSON.stringify({ kind: 'batching', provider: provider.name, calls, temperature: 0, summary, rows }, null, 1));
  console.log(`report: ${file}  (${calls} grading calls)`);
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'multilingual') await multilingual();
else if (mode === 'batching') await batching(args);
else throw new Error('usage: eval-grading.ts multilingual | batching <submissionId> [...]');
