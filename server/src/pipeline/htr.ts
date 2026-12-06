import { randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { ExtractedAnswer, Extraction, PageQuality, PageRef, RecognizedLine } from '@gradewise/shared';
import { config } from '../config';
import type { IQuestion } from '../models';
import type { ExtractionFile } from './extract';

/**
 * Stage 1 with the project's own handwriting recogniser.
 *
 *   scan → htr-service (pages → deskew → line segmentation → trained TrOCR) → lines
 *        → rule-based question association (this file) → Extraction
 *
 * No vision LLM reads the paper on this path. Gemini only grades the resulting text.
 */

export class HtrServiceError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
  }
}

export interface ServiceLine {
  index: number;
  box: [number, number, number, number];
  text: string;
  meanLogprob: number;
  minProb: number;
  confidence: number;
  lowConfidence: boolean;
  flags: string[];
  /** Recogniser that produced this reading (cascade); absent from older services. */
  model?: string;
}
export interface ServicePage {
  page: number;
  width: number;
  height: number;
  skewDeg: number;
  figures: number;
  /** Share of the page's text ink that ended up in a returned line (absent from older services). */
  inkCoverage?: number;
  seconds: number;
  lines: ServiceLine[];
}
export interface ServiceResult {
  model: string;
  calibrated: boolean;
  lowThreshold: number;
  pages: ServicePage[];
}

/**
 * POST with node:http(s) rather than fetch: fetch (undici) aborts any response whose headers take longer
 * than 300 s, and reading a long paper on a CPU can take far longer than that. Here the only limit is
 * HTR_TIMEOUT_MS of socket inactivity.
 */
function postMultipart(url: URL, body: Buffer, headers: Record<string, string>, timeoutMs: number): Promise<{ status: number; text: string }> {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(url, { method: 'POST', headers: { ...headers, 'Content-Length': String(body.length) }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error(`no response within ${Math.round(timeoutMs / 1000)} s`)));
    req.on('error', reject);
    req.end(body);
  });
}

/**
 * htr-service reads one paper at a time. Sending several at once made each paper's time limit run
 * while it waited behind the others, so long papers timed out unread. One call at a time per worker:
 * the limit then covers reading this paper only.
 */
let htrQueue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = htrQueue.then(task, task);
  htrQueue = run.catch(() => undefined);
  return run;
}

export interface HtrProgress {
  pagesRead: number;
  pages: number;
  /** True while the paper waits for another paper to finish (in this worker or in htr-service). */
  waiting: boolean;
}
const PROGRESS_POLL_MS = 5000;

/** Pages read so far for one transcribe request, or null if the service cannot say (older service, not started). */
async function readProgress(requestId: string): Promise<{ pagesRead: number; waiting: boolean } | null> {
  try {
    const res = await fetch(`${config.htr.serviceUrl}/v1/progress/${requestId}`, {
      headers: config.htr.token ? { 'X-HTR-Token': config.htr.token } : {},
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { pagesRead?: unknown; waiting?: unknown };
    return typeof body.pagesRead === 'number' ? { pagesRead: body.pagesRead, waiting: body.waiting === true } : null;
  } catch {
    return null;
  }
}

/** At least HTR_TIMEOUT_MS, and 5 minutes per page for long papers read on a CPU (0 pages = unknown). */
export function htrTimeoutMs(pageCount: number): number {
  return Math.max(config.htr.timeoutMs, pageCount * 5 * 60_000);
}

export async function callHtrService(
  file: ExtractionFile,
  pageCount = 0,
  onProgress?: (p: { pagesRead: number; waiting: boolean }) => void,
): Promise<ServiceResult> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.data)], { type: file.mimeType }), file.name);
  // Let the platform encode the multipart body, then send it ourselves.
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer());
  const headers: Record<string, string> = { 'Content-Type': encoded.headers.get('content-type') ?? 'multipart/form-data' };
  if (config.htr.token) headers['X-HTR-Token'] = config.htr.token;
  // Lets the worker ask how many pages have been read while the request is open.
  const requestId = randomUUID();
  headers['X-Request-Id'] = requestId;
  onProgress?.({ pagesRead: 0, waiting: true });
  let res: { status: number; text: string };
  try {
    res = await oneAtATime(async () => {
      const timer = onProgress
        ? setInterval(() => void readProgress(requestId).then((p) => p && onProgress(p)), PROGRESS_POLL_MS)
        : undefined;
      try {
        return await postMultipart(new URL(`${config.htr.serviceUrl}/v1/transcribe`), body, headers, htrTimeoutMs(pageCount));
      } finally {
        clearInterval(timer);
      }
    });
  } catch (err) {
    throw new HtrServiceError(`Handwriting recognition service unreachable at ${config.htr.serviceUrl}: ${(err as Error).message}`, false);
  }
  if (res.status < 200 || res.status >= 300) {
    // 4xx = this document cannot be read (retrying will not help); 5xx = service problem (retry).
    throw new HtrServiceError(`Handwriting recognition failed (${res.status}): ${res.text.slice(0, 200)}`, res.status >= 400 && res.status < 500);
  }
  return JSON.parse(res.text) as ServiceResult;
}

/* ------------------------------------------------- question association */

/** "Q1" → "1", "2(a)" → "2a", "Question 3" → "3". Null when the label has no number. */
export function labelKey(label: string): string | null {
  const m = label.toLowerCase().replace(/\s+/g, '').match(/(\d{1,3})\(?([a-z])?\)?/);
  return m ? m[1]! + (m[2] ?? '') : null;
}

// "Q1", "Q.1)", "Que 2", "Question 3:", "Ans 4", "Ans. 2(b)" — the student wrote a question marker.
const STRONG = /^\s*(?:q(?:ue(?:s(?:tion)?)?)?|ans(?:wer)?)\s*(?:no\.?)?\s*[.:)\-]?\s*(\d{1,3})\s*(?:\(\s*([a-z])\s*\)|([a-z])(?=[\s.:)\-]))?\s*[.:)\-\]]*\s*/i;
// "1)", "2.", "(3)", "4 -" — a bare number; could also be a list item inside an answer.
const WEAK = /^\s*\(?(\d{1,3})\s*(?:\(\s*([a-z])\s*\)|([a-z])(?=[\s.:)\-]))?\s*[.:)\]\-]\s*/i;

export interface MatchedLabel {
  key: string;
  /** strong: "Q2"/"Ans 2"; weak: "2) text"; number_only: a line that is just "2" or "2)". */
  strength: 'strong' | 'weak' | 'number_only';
  rest: string;
}
// A number opening a line, followed by punctuation (comma included: "28, Data") or directly by a word ("30 continuous").
const LINE_NUMBER = /^\s*\(?(\d{1,3})\s*(?:[.:)\],-]\s*|\s+(?=\p{L}))/u;
// A line that is only a number ("2", "(3)", "Q4"): segmenters often split a margin question number from its line.
const NUMBER_ONLY = /^\s*\(?\s*(\d{1,3})\s*([a-z])?\s*[.:)\]]?\s*$/i;

export function matchLabel(text: string): MatchedLabel | null {
  const n = NUMBER_ONLY.exec(text);
  if (n) return { key: n[1]! + (n[2] ?? '').toLowerCase(), strength: 'number_only', rest: '' };
  const s = STRONG.exec(text);
  if (s) return { key: s[1]! + (s[2] ?? s[3] ?? '').toLowerCase(), strength: 'strong', rest: text.slice(s[0].length) };
  const w = WEAK.exec(text);
  if (w) return { key: w[1]! + (w[2] ?? w[3] ?? '').toLowerCase(), strength: 'weak', rest: text.slice(w[0].length) };
  return null;
}

export interface PagedLine extends ServiceLine {
  page: number;
}

/* ------------------------------------------------- question-text anchors */

// Function words and answer markers: they say nothing about which question a line copies.
const STOP = new Set(
  'the and for with that this are was were from into its their them they there these those then than how what why which when where who whom does did can could any each also has have had been being such about between using use used all not but our your you per via ans que ques answer question'.split(
    ' ',
  ),
);

/** Lower-cased content words of a line or question (letters of any script; words with digits and short words dropped). */
export function contentTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ') // \p{M}: Indic vowel signs are combining marks
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !/\p{N}/u.test(t) && !STOP.has(t)); // "q13", "2fmax": markers and formulae
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/** Same word allowing for misreadings and word endings: "multiplicing" ~ "multiplexing", "samplely" ~ "sampling". */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 3) return false;
  return editDistance(a, b) <= Math.floor(Math.max(a.length, b.length) * 0.3);
}

/**
 * Thresholds for locating an answer whose question number was not read. PROVISIONAL: set by inspecting
 * two real 14–15 page papers (docs/HTR_AND_EXTRACTION_IMPROVEMENTS.md); every answer located this way is
 * routed for review, so a wrong placement is shown to the teacher rather than graded silently.
 */
export const ANCHOR_THRESHOLDS = {
  /** Copied question: at least this many of the question's words, in its order... */
  copyMinWords: 4,
  /** ...carrying at least this much distinctiveness (sum of word weights, see questionWeights)... */
  copyMinWeight: 8,
  /** ...and at least this share of the copied lines' words must be question words. */
  copyMinPrecision: 0.6,
  /** A copy this complete is trusted anywhere on the paper (answers written out of order). */
  strongCopyMinWords: 7,
  strongCopyMinWeight: 15,
  /** Heading worded like the question ("Importance of sampling & quantisation"), any word order. */
  headingMinWords: 2,
  headingMinWeight: 5,
  headingMinPrecision: 0.75,
  headingMaxWords: 10,
  /** The best question must beat the runner-up by this much weight, or the line is ambiguous. */
  margin: 1.5,
  /** Lines (from the anchor line on) that may hold the copied question. */
  window: 3,
  /** Weaker evidence (partial copy, heading) is trusted only for one of the next this-many questions still to be found. */
  sequenceSlack: 2,
} as const;

export interface QuestionAnchor {
  question: number;
  kind: 'copy' | 'heading';
  /** Question words found on the line(s). */
  words: number;
  weight: number;
  /** A near-complete copy of the question: trusted even out of sequence. */
  strong: boolean;
}

/** Ordered fuzzy match of line words against question words, maximising total weight. */
function weightedLcs(w: string[], q: string[], weights: number[]): { weight: number; words: number } {
  const S = Array.from({ length: w.length + 1 }, () => new Array<number>(q.length + 1).fill(0));
  const C = Array.from({ length: w.length + 1 }, () => new Array<number>(q.length + 1).fill(0));
  for (let i = 1; i <= w.length; i++) {
    for (let j = 1; j <= q.length; j++) {
      let s = S[i - 1]![j]!;
      let c = C[i - 1]![j]!;
      if (S[i]![j - 1]! > s) {
        s = S[i]![j - 1]!;
        c = C[i]![j - 1]!;
      }
      if (sameWord(w[i - 1]!, q[j - 1]!) && S[i - 1]![j - 1]! + weights[j - 1]! > s) {
        s = S[i - 1]![j - 1]! + weights[j - 1]!;
        c = C[i - 1]![j - 1]! + 1;
      }
      S[i]![j] = s;
      C[i]![j] = c;
    }
  }
  return { weight: S[w.length]![q.length]!, words: C[w.length]![q.length]! };
}

/** Unordered match: each distinct line word that is one of the question's words, with that word's weight. */
function bagMatch(w: string[], q: string[], weights: number[]): { weight: number; words: number } {
  let weight = 0;
  let words = 0;
  for (const t of new Set(w)) {
    let best = -1;
    q.forEach((x, j) => {
      if (weights[j]! > best && sameWord(t, x)) best = weights[j]!;
    });
    if (best >= 0) {
      weight += best;
      words += 1;
    }
  }
  return { weight, words };
}

/** Distinctiveness of each question word: words shared by many questions ("explain", "signal") count for less. */
function questionWeights(tokens: string[][]): number[][] {
  const n = tokens.length;
  return tokens.map((qt) => qt.map((t) => Math.log(1 + n / Math.max(1, tokens.filter((o) => o.some((x) => sameWord(x, t))).length))));
}

/**
 * For each line, the question whose wording the student appears to have written there, if any.
 * - copy: several of the question's words, in order, over up to three lines made mostly of question words,
 *   beginning on this line with the question's opening words.
 * - heading: a short line made almost only of the question's words, in any order.
 * Returns every question that qualifies, best first; clearBest picks one only if it is clearly ahead.
 * The caller decides whether to use an anchor (sequence, written markers elsewhere on the paper).
 */
export function findQuestionAnchors(questions: { text?: string }[], lines: Pick<PagedLine, 'text'>[]): QuestionAnchor[][] {
  const T = ANCHOR_THRESHOLDS;
  const qTokens = questions.map((q) => contentTokens(q.text ?? ''));
  const qWeights = questionWeights(qTokens);
  const lTokens = lines.map((l) => contentTokens(l.text));
  return lines.map((_, i) => {
    const own = lTokens[i]!;
    if (!own.length) return [];
    const scored = qTokens.map((qt, qi): QuestionAnchor | null => {
      if (!qt.length) return null;
      const wts = qWeights[qi]!;
      let copy: { words: number; weight: number } | null = null;
      if (weightedLcs(own, qt.slice(0, 10), wts.slice(0, 10)).words >= 2) {
        let window: string[] = [];
        for (let k = 0; k < T.window && i + k < lines.length; k++) {
          window = window.concat(lTokens[i + k]!);
          const m = weightedLcs(window, qt, wts);
          if (m.words >= T.copyMinWords && m.weight >= T.copyMinWeight && m.words / window.length >= T.copyMinPrecision && (!copy || m.weight > copy.weight)) copy = m;
        }
      }
      if (copy) return { question: qi, kind: 'copy', ...copy, strong: copy.words >= T.strongCopyMinWords && copy.weight >= T.strongCopyMinWeight };
      if (own.length > T.headingMaxWords) return null;
      const h = bagMatch(own, qt, wts);
      if (h.words >= T.headingMinWords && h.weight >= T.headingMinWeight && h.words / new Set(own).size >= T.headingMinPrecision) return { question: qi, kind: 'heading', ...h, strong: false };
      return null;
    });
    return scored.filter((s): s is QuestionAnchor => s !== null).sort((a, b) => b.weight - a.weight);
  });
}

/**
 * The best of a line's candidate questions among those allowed, or null when it is not clearly ahead of
 * the next allowed one: two similar questions ("noise reduction in speech" fits Q9 and Q17) are never guessed.
 */
export function clearBest(candidates: QuestionAnchor[], allowed: (question: number) => boolean = () => true): QuestionAnchor | null {
  const c = candidates.filter((a) => allowed(a.question));
  if (!c.length) return null;
  return c[1] && c[0]!.weight - c[1].weight < ANCHOR_THRESHOLDS.margin ? null : c[0]!;
}

/**
 * Numbers at the start of a line that may be a misread question marker: "89." (Q9), "913." (Q13),
 * "820." (Q20), "- Q 13", "8 17". A single bare digit ("2 Band pass") is a list item, never a hint.
 */
export function numberHints(text: string): number[] {
  const m = /^[^\p{L}\p{N}]{0,3}(\p{L}{1,2}\s?)?(\d{1,3})(?:\s+(\d{1,2})(?!\d))?/u.exec(text.trim());
  if (!m) return [];
  const [, letters, g, next] = m;
  const out = new Set<number>();
  if (g!.length >= 2) {
    out.add(Number(g));
    out.add(Number(g!.slice(1)));
  } else if (letters) out.add(Number(g));
  if (next) out.add(Number(next));
  return [...out];
}

/** How an 'inferred' answer's start was found (see ExtractedAnswer.located). */
export interface Located {
  method: 'question_copy' | 'question_heading' | 'question_number' | 'number_and_wording' | 'number_sequence';
  /** The question number as read, when it disagreed with the copied question text. */
  numberRead: string | null;
}

export interface Association {
  /** Per question (same order as `questions`): lines, their answer text (label stripped) and how the question was located. */
  answers: { lines: PagedLine[]; texts: string[]; segments: { text: string; line: PagedLine }[]; labelMatch: 'explicit' | 'inferred' | 'missing'; located?: Located }[];
  unassigned: PagedLine[];
}

/**
 * Assign recognised lines (in reading order) to questions.
 * - A strong marker ("Q2", "Ans 2") whose number is a question of this assessment starts that answer (explicit).
 * - A bare number ("2)") starts an answer only when the paper has no explicit markers at all and it is a
 *   later question not yet started (inferred); otherwise it is answer text (e.g. a numbered list).
 * - A line that is only a number ("2") starts an answer only if it is exactly the next question (inferred).
 * - With a single question and no marker, every line belongs to it (inferred).
 * When a question's number was not read (students' "Q1" read as "all", "Q9" as "89."), its answer can also
 * start where the student wrote the question's wording (findQuestionAnchors) or a partly read number:
 * - a near-complete copy of the question starts it anywhere on the paper;
 * - a partial copy, a heading, or a partly read number only if it is one of the next questions still to be
 *   found, so an answer that merely mentions another question's words does not jump ahead;
 * - a written number is overruled only when the line clearly copies a different, unmarked question AND the
 *   number is doubtful (that number already appeared earlier, or the line hardly matches its question).
 * - an answer written out of order ("27." after Q34): a number opening a line starts a question not yet
 *   found, earlier or later, when that line or the next mentions the question's wording.
 * - a run of short numbered answers ("1. A", "2, D": multiple choice), also when written after later answers.
 * - one explicit-looking "Q1" on a paper numbered with bare numbers does not switch the paper to markers.
 * All of these are 'inferred' with `located` set, and routed for review. Questions too alike to tell
 * apart are never guessed.
 */
export function associate(questions: (Pick<IQuestion, 'label'> & { text?: string })[], lines: PagedLine[]): Association {
  const T = ANCHOR_THRESHOLDS;
  const keys = questions.map((q) => labelKey(q.label));
  const answers: Association['answers'] = questions.map(() => ({ lines: [], texts: [], segments: [], labelMatch: 'missing' }));
  const unassigned: PagedLine[] = [];
  const started = new Set<number>();
  const indexOf = (key: string) => {
    const qi = keys.indexOf(key);
    return qi < 0 && /[a-z]$/.test(key) ? keys.indexOf(key.slice(0, -1)) : qi; // "2a" written, question labelled "2"
  };
  const labels = lines.map((l) => matchLabel(l.text));
  const strongAt = labels.map((m) => (m?.strength === 'strong' ? indexOf(m.key) : -1));
  // When the student writes explicit markers ("Q4", "Ans 2"), bare numbers are list items, never answer starts.
  // One explicit-looking marker on a paper otherwise numbered with bare numbers is more likely a term inside
  // an answer ("Q1 - 1.5 IQR", the first quartile) than the paper's numbering style.
  const strongQs = new Set(strongAt.filter((qi) => qi >= 0));
  const bareQs = new Set(labels.map((m) => (m && m.strength !== 'strong' ? indexOf(m.key) : -1)).filter((qi) => qi >= 0));
  const paperUsesStrongMarkers = strongQs.size >= 2 || (strongQs.size === 1 && bareQs.size < 5);
  const candidates = questions.length > 1 ? findQuestionAnchors(questions, lines) : lines.map(() => []);
  // Judged against every question: used where the reading position is not yet known.
  const anchors = candidates.map((c) => clearBest(c));
  const qTokens = questions.map((q) => contentTokens(q.text ?? ''));
  const wordsOf = (qi: number, i: number) => {
    const lt = contentTokens(lines[i]!.text);
    return lt.filter((t) => qTokens[qi]!.some((x) => sameWord(t, x))).length;
  };
  // A written number contradicted by the wording on its own line (e.g. "Q13! Image processing for
  // agricultural satellite image" when Q18 is the satellite question).
  const overruled = strongAt.map((x, i) => {
    const a = anchors[i];
    if (x < 0 || !a || a.question === x || strongAt.some((y, j) => j !== i && y === a.question)) return null;
    const repeated = strongAt.some((y, j) => j < i && y === x);
    return repeated || wordsOf(x, i) * 2 <= a.words ? a : null;
  });
  // A near-complete copy elsewhere outranks weaker evidence for the same question; the best copy wins.
  const bestStrong = new Map<number, number>();
  for (const a of anchors) if (a?.strong) bestStrong.set(a.question, Math.max(bestStrong.get(a.question) ?? 0, a.weight));
  const bestStrongAt = new Map<number, number>();
  anchors.forEach((a, i) => {
    if (a?.strong && a.weight >= bestStrong.get(a.question)! && !bestStrongAt.has(a.question)) bestStrongAt.set(a.question, i);
  });
  // A misread number ("Q1$p" written for Q14) must not take its question from the student's real answer.
  // When neither the marker line nor the next shares a word with that question, the marker is ignored
  // (the line stays with the current answer) if the question's text is clearly copied out elsewhere, or if
  // the number is far out of order between the markers around it (Q1 between Q12 and Q16).
  const doubtful = strongAt.map((x, i) => {
    // On a bare-number paper, a "Q1" after the student's own "1." is part of an answer, not a new start.
    if (x >= 0 && !paperUsesStrongMarkers && labels.slice(0, i).some((m) => m && m.strength !== 'strong' && indexOf(m.key) === x)) return true;
    if (x < 0 || overruled[i] || !qTokens[x]!.length || wordsOf(x, i) > 0 || (i + 1 < lines.length && wordsOf(x, i + 1) > 0)) return false;
    const copyAt = bestStrongAt.get(x);
    if (copyAt !== undefined && Math.abs(copyAt - i) > T.window) return true;
    const before = strongAt.slice(0, i).filter((y, j) => y >= 0 && !overruled[j]);
    const after = strongAt.slice(i + 1).filter((y, j) => y >= 0 && !overruled[i + 1 + j]);
    const prev = before[before.length - 1];
    const next = after[0];
    return prev !== undefined && x < prev - T.sequenceSlack && (next === undefined || x < next - T.sequenceSlack);
  });
  // Questions whose number the student wrote and the reader read: their start is known, never inferred.
  const marked = new Set(strongAt.filter((qi, i) => qi >= 0 && !overruled[i] && !doubtful[i]));
  let current = -1;
  const expected = () => {
    const out: number[] = [];
    for (let q = current + 1; q < questions.length && out.length < T.sequenceSlack; q++) if (!started.has(q) && !marked.has(q)) out.push(q);
    return out;
  };
  const begin = (qi: number, labelMatch: 'explicit' | 'inferred', located?: Located) => {
    current = qi;
    started.add(qi);
    if (answers[qi]!.labelMatch !== 'explicit') answers[qi]!.labelMatch = labelMatch;
    if (located) answers[qi]!.located = located;
  };
  const methodOf = (a: QuestionAnchor): Located['method'] => (a.kind === 'copy' ? 'question_copy' : 'question_heading');
  // Students often answer out of order ("27." written after Q34). A number at the start of a line
  // ("27.", "28,", "30 continuous") starts a question not yet found — earlier or later — only when that
  // line or the next mentions the question's wording, so a list item ("1) fast to compute") stays text.
  const numberedOutOfOrder = (i: number): { question: number; rest: string } | null => {
    if (paperUsesStrongMarkers) return null;
    const lm = LINE_NUMBER.exec(lines[i]!.text);
    const qi = lm ? indexOf(lm[1]!) : -1;
    if (!lm || qi < 0 || qi === current || started.has(qi) || marked.has(qi)) return null;
    const words = wordsOf(qi, i) + (i + 1 < lines.length ? wordsOf(qi, i + 1) : 0);
    return words >= 1 ? { question: qi, rest: lines[i]!.text.slice(lm[0].length) } : null;
  };
  // Multiple-choice answers are often a run of short numbered lines ("1. A", "2, D", "3, A"), sometimes
  // written after the long answers. A short numbered line starts its question (not yet found) when it
  // continues such a run or the next question's number follows within three lines. Long lines are left to
  // the rules above, so a numbered list inside an answer ("1) fast to compute") stays text.
  const lineNums = lines.map((l) => {
    const lm = LINE_NUMBER.exec(l.text);
    return lm ? { question: indexOf(lm[1]!), length: lm[0].length } : null;
  });
  const shortNumbered = (i: number) => {
    const n = lineNums[i];
    return !!n && n.question >= 0 && lines[i]!.text.slice(n.length).trim().length <= 3;
  };
  let currentInRun = false;
  const numberedRun = (i: number): { question: number; rest: string } | null => {
    if (paperUsesStrongMarkers || !shortNumbered(i)) return null;
    const { question: qi, length } = lineNums[i]!;
    if (qi === current || started.has(qi) || marked.has(qi)) return null;
    // Inside a run any unanswered number starts its question: MCQs in two columns are read interleaved (1, 11, 2, 12 …).
    const continues = currentInRun;
    const startsRun = [i + 1, i + 2, i + 3].some((j) => j < lines.length && shortNumbered(j) && lineNums[j]!.question === qi + 1 && !started.has(qi + 1));
    return continues || startsRun ? { question: qi, rest: lines[i]!.text.slice(length) } : null;
  };

  for (const [i, line] of lines.entries()) {
    const m = labels[i];
    let text = line.text;
    const before = current;
    const over = overruled[i];
    if (over && !started.has(over.question)) {
      begin(over.question, 'inferred', { method: methodOf(over), numberRead: m!.key });
      text = m!.rest;
    } else if (m && indexOf(m.key) >= 0 && !doubtful[i] && (m.strength === 'strong' || (!paperUsesStrongMarkers && !started.has(indexOf(m.key)) && (m.strength === 'weak' ? indexOf(m.key) > current : indexOf(m.key) === current + 1)))) {
      // weak "2)": a later question not yet started; number-only "2": exactly the next question. Stray digits
      // (bullets, page numbers, misread marks) must not jump the answer to an unrelated question.
      begin(indexOf(m.key), m.strength === 'strong' ? 'explicit' : 'inferred');
      text = m.rest;
    } else {
      // Judged against the questions still to be found and the current one: an earlier, similar question
      // that is already answered does not make this line ambiguous.
      const a = clearBest(candidates[i]!, (q) => !started.has(q) || q === current);
      const next = expected();
      const trusted =
        a && !started.has(a.question) && !marked.has(a.question) && (a.strong ? a.weight >= bestStrong.get(a.question)! : next.includes(a.question) && !bestStrong.has(a.question));
      const q = next[0];
      if (trusted) {
        begin(a.question, 'inferred', { method: methodOf(a), numberRead: null });
        // "1) Explain the role…": the number the student wrote agrees with the copied text.
        if (m && indexOf(m.key) === a.question) text = m.rest;
      } else if (q !== undefined && !bestStrong.has(q) && numberHints(line.text).includes(Number(keys[q])) && wordsOf(q, i) >= 1) {
        // A partly read number ("89." for Q9) where the next question is expected, with some of its wording.
        begin(q, 'inferred', { method: 'question_number', numberRead: null });
      } else {
        const o = numberedOutOfOrder(i);
        const run = o ? null : numberedRun(i);
        if (o) {
          begin(o.question, 'inferred', { method: 'number_and_wording', numberRead: null });
          text = o.rest;
        } else if (run) {
          begin(run.question, 'inferred', { method: 'number_sequence', numberRead: null });
          text = run.rest;
        }
      }
    }
    if (current !== before) currentInRun = shortNumbered(i);
    if (current < 0) {
      unassigned.push(line);
      continue;
    }
    answers[current]!.lines.push(line);
    if (text.trim()) {
      answers[current]!.texts.push(text.trim());
      answers[current]!.segments.push({ text: text.trim(), line });
    }
  }
  if (questions.length === 1 && started.size === 0 && unassigned.length) {
    const all = unassigned.splice(0);
    const segments = all.filter((l) => l.text.trim()).map((l) => ({ text: l.text.trim(), line: l }));
    answers[0] = { lines: all, texts: segments.map((x) => x.text), segments, labelMatch: 'inferred' };
  }
  return { answers, unassigned };
}

// Pre-printed notebook furniture and page numbers: never part of an answer.
const FURNITURE = /^[\s([|]*(date|page|pg\.?|page\s*no\.?|classmate|sundaram|apsara|navneet|for educational use)\b/i;
const LONE_NUMBER = /^[\s()[\]|.,:-]*\d{0,3}[\s()[\]|.,:-]*$/;

/** True for notebook headers/footers ("Date", "Page", "classmate") and a lone page number at the top/bottom edge. */
export function isPageFurniture(line: Pick<ServiceLine, 'text' | 'box'>): boolean {
  const text = line.text.trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  const [yMin, , yMax] = line.box;
  if (FURNITURE.test(text) && words <= 4) return true;
  return (yMin < 90 || yMax > 930) && LONE_NUMBER.test(text);
}

function unionBoxes(boxes: [number, number, number, number][]): [number, number, number, number] {
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

/**
 * Stage 1 for answers in a script the handwriting model cannot read (Hindi, Marathi, Gujarati): nothing
 * is read and nothing is guessed. Every answer is marked not read, so the teacher marks it from the scan
 * (or types it in for an AI suggestion).
 */
export function scriptNotSupportedExtraction(questions: Pick<IQuestion, '_id'>[], pageCount: number): Extraction {
  return {
    provider: 'gradewise-htr',
    model: 'none (answer script not supported)',
    isMock: false,
    answers: questions.map((q) => ({
      questionId: String(q._id),
      found: false,
      text: '',
      pages: [],
      regions: [],
      legibility: 'blank',
      labelMatch: 'missing',
      located: null,
      notRead: 'script_not_supported',
      illegibleSpans: 0,
      notes: '',
      readAgreement: null,
      secondReadText: null,
      lines: [],
      recognition: null,
    })),
    pageQuality: Array.from({ length: pageCount }, (_, i) => ({ page: i + 1, quality: 'fair' as const, issues: ['not read: answer script not supported by the handwriting model'] })),
    unassignedText: '',
    detectedStudentName: null,
    detectedStudentId: null,
    completedAt: new Date().toISOString(),
    stats: { pages: pageCount, lines: 0, furnitureLines: 0, unassignedLines: 0, illegibleLines: 0, lowConfidenceLines: 0, answersFound: 0, recognitionSeconds: 0 },
  };
}

/** Recognise every file with htr-service and build the stage-1 Extraction. */
export async function extractWithHtr(questions: IQuestion[], files: ExtractionFile[], pages: PageRef[], onProgress?: (p: HtrProgress) => void): Promise<Extraction> {
  const results = [];
  const t0 = Date.now();
  let before = 0;
  for (const [i, file] of files.entries()) {
    const n = pages.filter((p) => p.fileIndex === i).length;
    const report = onProgress && ((p: { pagesRead: number; waiting: boolean }) => onProgress({ pagesRead: before + Math.min(p.pagesRead, n), pages: pages.length, waiting: p.waiting }));
    results.push(await callHtrService(file, n, report));
    before += n;
  }
  const recognitionSeconds = Math.round((Date.now() - t0) / 100) / 10;
  let totalLines = 0;
  let furnitureLines = 0;
  const model = results[0]?.model ?? 'unknown';
  const calibrated = results.every((r) => r.calibrated);

  // Reading order across the whole paper: submission page order, then line order within a page.
  const ordered: PagedLine[] = [];
  const pageQuality: PageQuality[] = [];
  for (const ref of [...pages].sort((a, b) => a.page - b.page)) {
    const sp = results[ref.fileIndex]?.pages.find((p) => p.page === ref.pageInFile);
    if (!sp) {
      pageQuality.push({ page: ref.page, quality: 'poor', issues: ['page could not be processed'] });
      continue;
    }
    for (const l of sp.lines) {
      totalLines += 1;
      if (isPageFurniture(l)) furnitureLines += 1;
      else ordered.push({ ...l, page: ref.page });
    }
    const low = sp.lines.filter((l) => l.lowConfidence).length;
    const share = sp.lines.length ? low / sp.lines.length : 1;
    const issues: string[] = [];
    if (!sp.lines.length) issues.push('no handwriting lines found');
    if (low) issues.push(`${low} of ${sp.lines.length} lines read with low confidence`);
    if (Math.abs(sp.skewDeg) >= 3) issues.push(`rotated ${sp.skewDeg.toFixed(1)}°`);
    if (sp.figures) issues.push(`${sp.figures} drawing/figure region(s) not transcribed`);
    // Writing that was found on the page but not placed in any line was never read: say so.
    const coverage = sp.inkCoverage ?? 1;
    const missedInk = coverage < config.htr.minInkCoverage;
    if (missedInk) issues.push(`about ${Math.round((1 - coverage) * 100)}% of the writing on this page was not read; check the scan`);
    const quality =
      !sp.lines.length || share >= 0.5 || coverage < config.htr.minInkCoverage - 0.15 ? 'poor' : share >= 0.2 || missedInk ? 'fair' : 'good';
    pageQuality.push({ page: ref.page, quality, issues, unreadWriting: missedInk ? Math.round((1 - coverage) * 1000) / 1000 : null });
  }

  const assoc = associate(questions, ordered);
  const answers: ExtractedAnswer[] = questions.map((q, i) => {
    const a = assoc.answers[i]!;
    // The transcript the grader sees: a line the recogniser is very unsure about becomes "[illegible]",
    // so marks cannot be awarded on an invented reading. The raw reading of every line stays in `lines`.
    const unsure = (x: { line: PagedLine }) => x.line.confidence < config.htr.illegibleBelow;
    const illegible = a.segments.filter(unsure).length;
    const text = a.segments
      .map((x) => (unsure(x) ? '[illegible]' : x.text))
      .join('\n')
      .trim();
    if (!a.lines.length || !text) {
      return {
        questionId: String(q._id),
        found: false,
        text: '',
        pages: [],
        regions: [],
        legibility: 'blank',
        labelMatch: 'missing',
        located: null,
        illegibleSpans: 0,
        notes: a.lines.length ? 'Only the question number was found.' : '',
        readAgreement: null,
        secondReadText: null,
        lines: [],
        recognition: null,
      };
    }
    const lines: RecognizedLine[] = a.lines.map((l) => ({ page: l.page, box: l.box, text: l.text, confidence: l.confidence, lowConfidence: l.lowConfidence, ...(l.model ? { model: l.model } : {}) }));
    const confs = a.lines.map((l) => l.confidence);
    const low = a.lines.filter((l) => l.lowConfidence).length;
    const answerPages = [...new Set(a.lines.map((l) => l.page))].sort((x, y) => x - y);
    return {
      questionId: String(q._id),
      found: true,
      text,
      pages: answerPages,
      regions: answerPages.map((p) => ({ page: p, box: unionBoxes(a.lines.filter((l) => l.page === p).map((l) => l.box)) })),
      legibility:
        low / a.lines.length >= 0.6 || illegible / Math.max(a.segments.length, 1) >= 0.6
          ? 'illegible'
          : low > 0 || illegible > 0
            ? 'partly_legible'
            : 'clear',
      labelMatch: a.labelMatch === 'missing' ? 'inferred' : a.labelMatch,
      located: a.located ?? null,
      illegibleSpans: illegible,
      notes: a.lines.some((l) => l.flags.includes('no_detector_support')) ? 'Some lines were found from ink only (the text detector missed them).' : '',
      readAgreement: null,
      secondReadText: null,
      lines,
      recognition: {
        engine: 'htr',
        model,
        meanConfidence: Math.round((confs.reduce((x, y) => x + y, 0) / confs.length) * 1000) / 1000,
        minConfidence: Math.round(Math.min(...confs) * 1000) / 1000,
        lowConfidenceLines: low,
        calibrated,
      },
    };
  });

  return {
    provider: 'gradewise-htr',
    model,
    isMock: false,
    answers,
    pageQuality,
    unassignedText: assoc.unassigned.map((l) => l.text).join('\n').slice(0, 4000),
    // Identity is never read from the paper by a model on this path; it comes from the file name or the teacher.
    detectedStudentName: null,
    detectedStudentId: null,
    completedAt: new Date().toISOString(),
    stats: {
      pages: pageQuality.length,
      lines: totalLines,
      furnitureLines,
      unassignedLines: assoc.unassigned.length,
      illegibleLines: answers.reduce((n, a) => n + a.illegibleSpans, 0),
      lowConfidenceLines: ordered.filter((l) => l.lowConfidence).length,
      answersFound: answers.filter((a) => a.found).length,
      recognitionSeconds,
    },
  };
}
