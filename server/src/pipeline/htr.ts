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

export async function callHtrService(file: ExtractionFile): Promise<ServiceResult> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.data)], { type: file.mimeType }), file.name);
  // Let the platform encode the multipart body, then send it ourselves.
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer());
  const headers: Record<string, string> = { 'Content-Type': encoded.headers.get('content-type') ?? 'multipart/form-data' };
  if (config.htr.token) headers['X-HTR-Token'] = config.htr.token;
  let res: { status: number; text: string };
  try {
    res = await postMultipart(new URL(`${config.htr.serviceUrl}/v1/transcribe`), body, headers, config.htr.timeoutMs);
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

export interface Association {
  /** Per question (same order as `questions`): lines, their answer text (label stripped) and how the question was located. */
  answers: { lines: PagedLine[]; texts: string[]; segments: { text: string; line: PagedLine }[]; labelMatch: 'explicit' | 'inferred' | 'missing' }[];
  unassigned: PagedLine[];
}

/**
 * Assign recognised lines (in reading order) to questions.
 * - A strong marker ("Q2", "Ans 2") whose number is a question of this assessment starts that answer (explicit).
 * - A bare number ("2)") starts an answer only when the paper has no explicit markers at all and it is a
 *   later question not yet started (inferred); otherwise it is answer text (e.g. a numbered list).
 * - A line that is only a number ("2") starts an answer only if it is exactly the next question (inferred).
 * - With a single question and no marker, every line belongs to it (inferred).
 * Nothing is matched by content similarity: an ambiguous paper is routed to the teacher instead.
 */
export function associate(questions: Pick<IQuestion, 'label'>[], lines: PagedLine[]): Association {
  const keys = questions.map((q) => labelKey(q.label));
  const answers: Association['answers'] = questions.map(() => ({ lines: [], texts: [], segments: [], labelMatch: 'missing' }));
  const unassigned: PagedLine[] = [];
  const started = new Set<number>();
  const indexOf = (key: string) => {
    const qi = keys.indexOf(key);
    return qi < 0 && /[a-z]$/.test(key) ? keys.indexOf(key.slice(0, -1)) : qi; // "2a" written, question labelled "2"
  };
  // When the student writes explicit markers ("Q4", "Ans 2"), bare numbers are list items, never answer starts.
  const paperUsesStrongMarkers = lines.some((l) => {
    const m = matchLabel(l.text);
    return m?.strength === 'strong' && indexOf(m.key) >= 0;
  });
  let current = -1;
  for (const line of lines) {
    const m = matchLabel(line.text);
    let text = line.text;
    if (m) {
      const qi = indexOf(m.key);
      const acceptWeak = m.strength === 'weak' && !paperUsesStrongMarkers && qi > current && !started.has(qi);
      // A bare number on its own line is accepted only as the NEXT question in sequence: stray digits
      // (bullets, page numbers, misread marks) must not jump the answer to an unrelated question.
      const acceptNumberOnly = m.strength === 'number_only' && !paperUsesStrongMarkers && qi === current + 1 && !started.has(qi);
      if (qi >= 0 && (m.strength === 'strong' || acceptWeak || acceptNumberOnly)) {
        current = qi;
        started.add(qi);
        if (answers[qi]!.labelMatch !== 'explicit') answers[qi]!.labelMatch = m.strength === 'strong' ? 'explicit' : 'inferred';
        text = m.rest;
      }
    }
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

/** Recognise every file with htr-service and build the stage-1 Extraction. */
export async function extractWithHtr(questions: IQuestion[], files: ExtractionFile[], pages: PageRef[]): Promise<Extraction> {
  const results = [];
  const t0 = Date.now();
  for (const file of files) results.push(await callHtrService(file));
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
