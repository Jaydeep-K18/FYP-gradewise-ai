/**
 * Real-document workflow test against the RUNNING stack (API :4000, worker, htr-service :8100).
 *   npx tsx scripts/workflow-test.ts <scan.pdf> <fixture.json> [uploadName]
 * Creates (once) a local test teacher whose generated credentials are kept in server/.env.workflow-test
 * (gitignored), creates the assessment, uploads the scan, waits for processing and writes a JSON report
 * to htr/results/. Local development only.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const API = process.env.WORKFLOW_API ?? 'http://localhost:4000/api';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(API)) throw new Error('workflow-test only runs against a local API');
const [pdfPath, fixturePath, uploadName = 'W001_workflow_test.pdf'] = process.argv.slice(2);
if (!pdfPath || !fixturePath) throw new Error('usage: workflow-test.ts <scan.pdf> <fixture.json> [uploadName]');

const credFile = path.resolve(import.meta.dirname, '..', '.env.workflow-test');
if (!existsSync(credFile)) {
  writeFileSync(credFile, `EMAIL=workflow.test@gradewise.test\nPASSWORD=${randomBytes(18).toString('base64url')}\n`);
}
const cred: Record<string, string> = Object.fromEntries(
  readFileSync(credFile, 'utf8')
    .trim()
    .split('\n')
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);

let cookie = '';
async function call(method: string, p: string, body?: unknown, form?: FormData) {
  const headers: Record<string, string> = { 'X-Requested-With': 'gradewise' };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${p}`, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0]!;
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const reg = await call('POST', '/auth/register', { name: 'Workflow Test Teacher', email: cred.EMAIL, password: cred.PASSWORD });
if (reg.status === 409) {
  const login = await call('POST', '/auth/login', { email: cred.EMAIL, password: cred.PASSWORD });
  if (login.status !== 200) throw new Error(`login failed: ${login.status}`);
} else if (reg.status !== 201) {
  throw new Error(`register failed: ${JSON.stringify(reg.body)}`);
}

const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
delete fixture._note;
const created = await call('POST', '/assessments', fixture);
if (created.status !== 201) throw new Error(`assessment: ${JSON.stringify(created.body)}`);
const assessmentId = created.body.assessment.id as string;

const form = new FormData();
form.append('files', new Blob([readFileSync(pdfPath)], { type: 'application/pdf' }), uploadName);
const up = await call('POST', `/assessments/${assessmentId}/submissions`, undefined, form);
if (up.status !== 201 || !up.body.submissions.length) throw new Error(`upload: ${JSON.stringify(up.body)}`);
const submissionId = up.body.submissions[0].id as string;
console.log(`assessment ${assessmentId} submission ${submissionId}; waiting for the worker...`);

const started = Date.now();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let detail: any;
for (;;) {
  detail = (await call('GET', `/submissions/${submissionId}`)).body;
  if (!['uploaded', 'queued', 'extracting', 'grading'].includes(detail.submission.status)) break;
  if (Date.now() - started > 30 * 60_000) throw new Error('timed out after 30 min');
  await new Promise((r) => setTimeout(r, 5000));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const report = {
  createdAt: new Date().toISOString(),
  assessmentId,
  submissionId,
  status: detail.submission.status,
  error: detail.submission.error,
  seconds: Math.round((Date.now() - started) / 1000),
  extraction: detail.extraction && {
    provider: detail.extraction.provider,
    model: detail.extraction.model,
    pageQuality: detail.extraction.pageQuality,
    unassignedChars: detail.extraction.unassignedText.length,
  },
  questions: (detail.extraction?.answers ?? []).map((a: Any, i: number) => {
    const ev = detail.evaluations.find((e: Any) => e.questionId === a.questionId);
    return {
      label: fixture.questions[i].label,
      found: a.found,
      labelMatch: a.labelMatch,
      lines: a.lines?.length ?? 0,
      lowConfidenceLines: a.recognition?.lowConfidenceLines ?? null,
      text: a.text,
      suggestedMarks: ev?.ai.suggestedMarks ?? null,
      maxMarks: ev?.maxMarks,
      reviewLevel: ev?.review.level,
      reasons: ev?.review.reasons.map((r: Any) => r.code),
    };
  }),
};
const outDir = path.resolve(import.meta.dirname, '..', '..', 'htr', 'results');
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `workflow-test__${report.createdAt.replace(/[:.]/g, '-')}.json`);
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, questions: report.questions.map((q: Any) => ({ ...q, text: String(q.text).slice(0, 90) })) }, null, 2));
console.log(`report: ${out}`);
