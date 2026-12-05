/**
 * End-to-end processing benchmark on real papers, through the REAL queue, worker and htr-service.
 * Local development only.
 *
 *   npx tsx scripts/bench-papers.ts <submissionId> [<submissionId> ...] [--keep]
 *
 * Copies the given papers (their stored scans) into a temporary "Speed benchmark" assessment with the
 * same questions, owned by the same teacher, and queues them exactly as an upload does. A worker
 * (`npm run start:worker -w server`) and htr-service must be running. The script then watches the jobs
 * and records, per paper: pages, lines, attempts, queue wait, reading time, grading time, total. It
 * writes htr/results/speed/papers-<stamp>.json and deletes the temporary assessment unless --keep.
 * The source papers and their teacher decisions are never modified.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Types } from 'mongoose';
import { repoRoot } from '../src/config';
import { connectDb, disconnectDb } from '../src/db';
import { enqueueSubmission } from '../src/jobs/queue';
import { Assessment, AuditEvent, Evaluation, Job, Submission } from '../src/models';
import { deleteSubmissionCascade } from '../src/services/domain';
import { getStorage } from '../src/storage';

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const ids = args.filter((a) => !a.startsWith('--'));
if (ids.length === 0) throw new Error('usage: bench-papers.ts <submissionId> [...] [--keep]');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const secs = (ms: number) => Math.round(ms / 100) / 10;

await connectDb(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27027/gradewise', 15_000);
const storage = getStorage();
const sources = await Promise.all(ids.map((id) => Submission.findById(id).lean()));
if (sources.some((s) => !s)) throw new Error('A source paper was not found');
const srcAssessment = await Assessment.findById(sources[0]!.assessment).lean();
if (!srcAssessment) throw new Error('Source assessment not found');
if (sources.some((s) => String(s!.assessment) !== String(srcAssessment._id))) throw new Error('All papers must belong to one assessment');

const busy = await Job.countDocuments({ status: { $in: ['queued', 'processing'] } });
if (busy > 0) throw new Error(`${busy} other job(s) are queued or running; the timing would not be clean`);

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const assessment = await Assessment.create({
  owner: srcAssessment.owner,
  title: `Speed benchmark ${stamp} (temporary copy)`,
  subject: srcAssessment.subject,
  description: 'Created by scripts/bench-papers.ts; deleted when the benchmark ends.',
  answerLanguage: 'en',
  questions: srcAssessment.questions.map((q) => ({ ...q, _id: new Types.ObjectId(), criteria: q.criteria.map((c) => ({ ...c, _id: new Types.ObjectId() })) })),
});

const batchId = randomUUID();
const papers: { id: Types.ObjectId; label: string; pages: number }[] = [];
for (const [n, src] of sources.entries()) {
  const _id = new Types.ObjectId();
  const files = [];
  for (const [index, f] of src!.files.entries()) {
    const storageKey = `${String(srcAssessment.owner)}/${String(assessment._id)}/${String(_id)}/${index}-${randomUUID().slice(0, 8)}.${f.storageKey.split('.').pop()}`;
    await storage.put(storageKey, await storage.getBuffer(f.storageKey), f.mimeType);
    files.push({ ...f, storageKey });
  }
  const label = `Benchmark paper ${String.fromCharCode(65 + n)}`;
  await Submission.create({
    _id,
    owner: src!.owner,
    assessment: assessment._id,
    batchId,
    studentName: label,
    studentId: '',
    identitySource: 'teacher',
    files,
    pages: src!.pages,
    status: 'uploaded',
  });
  papers.push({ id: _id, label, pages: src!.pages.length });
}

console.log(`queued ${papers.length} papers (${papers.reduce((s, p) => s + p.pages, 0)} pages) at ${new Date().toISOString()}`);
const t0 = Date.now();
for (const p of papers) await enqueueSubmission({ _id: p.id, owner: srcAssessment.owner, assessment: assessment._id });

type Seen = { status: string; at: number };
const timeline = new Map<string, Seen[]>(papers.map((p) => [String(p.id), [{ status: 'queued', at: 0 }]]));
const lastLine = new Map<string, string>();
const DONE = ['needs_review', 'finalized', 'failed'];
for (;;) {
  const subs = await Submission.find({ _id: { $in: papers.map((p) => p.id) } }).lean();
  for (const s of subs) {
    const tl = timeline.get(String(s._id))!;
    if (tl[tl.length - 1]!.status !== s.status) tl.push({ status: s.status, at: Date.now() - t0 });
    const prog = s.progress as { pagesRead?: number; pages?: number; waiting?: boolean } | null;
    const line = `${papers.find((p) => String(p.id) === String(s._id))!.label}: ${s.status}${prog ? ` ${prog.waiting ? 'waiting' : `page ${prog.pagesRead}/${prog.pages}`}` : ''}`;
    if (lastLine.get(String(s._id)) !== line) {
      lastLine.set(String(s._id), line);
      console.log(`[${secs(Date.now() - t0)} s] ${line}`);
    }
  }
  if (subs.every((s) => DONE.includes(s.status))) break;
  if (Date.now() - t0 > 4 * 3600_000) throw new Error('Gave up after 4 hours');
  await sleep(5000);
}
const totalMs = Date.now() - t0;

const rows = [];
for (const p of papers) {
  const s = (await Submission.findById(p.id).lean())!;
  const job = await Job.findOne({ submission: p.id }).lean();
  const tl = timeline.get(String(p.id))!;
  const at = (status: string) => tl.find((x) => x.status === status)?.at ?? null;
  const extractingAt = at('extracting');
  const gradingAt = at('grading');
  const doneAt = tl[tl.length - 1]!.at;
  const stats = s.extraction?.stats;
  rows.push({
    paper: p.label,
    pages: p.pages,
    lines: stats?.lines ?? null,
    answersFound: stats?.answersFound ?? null,
    status: s.status,
    error: s.error,
    attempts: job?.attempts ?? s.attempts,
    queueWaitS: extractingAt === null ? null : secs(extractingAt),
    readingS: extractingAt === null || gradingAt === null ? null : secs(gradingAt - extractingAt),
    recogniserSecondsReported: stats?.recognitionSeconds ?? null,
    gradingS: gradingAt === null ? null : secs(doneAt - gradingAt),
    totalS: secs(doneAt),
    secondsPerPage: extractingAt === null || gradingAt === null ? null : Math.round(((gradingAt - extractingAt) / 1000 / p.pages) * 10) / 10,
    timeline: tl.map((x) => ({ ...x, at: secs(x.at) })),
  });
}
const report = {
  kind: 'end-to-end papers',
  sources: ids,
  startedAt: new Date(t0).toISOString(),
  totalS: secs(totalMs),
  pages: papers.reduce((s, p) => s + p.pages, 0),
  rows,
};
console.log(JSON.stringify(report, null, 1));
const outDir = path.join(repoRoot, 'htr', 'results', 'speed');
mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `papers-${stamp}.json`);
writeFileSync(file, JSON.stringify(report, null, 1));
console.log(`report: ${file}`);

if (!keep) {
  for (const p of papers) {
    const s = await Submission.findById(p.id);
    if (s) await deleteSubmissionCascade(s);
  }
  await Evaluation.deleteMany({ assessment: assessment._id });
  await AuditEvent.deleteMany({ assessment: assessment._id });
  await Assessment.deleteOne({ _id: assessment._id });
  console.log('temporary benchmark assessment deleted');
}
await disconnectDb();
