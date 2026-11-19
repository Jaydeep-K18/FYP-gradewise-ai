import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  type HtrModelStatus,
  HtrModelCardSchema,
} from '@gradewise/shared';
import type {
  HtrConsentUpdate,
  HtrDocumentDetail,
  HtrDocumentSummary,
  HtrLine as HtrLineDTO,
  HtrLineUpdate,
  HtrOverview,
  HtrRelease,
  HtrStatusCounts,
} from '@gradewise/shared';
import { config } from '../config';
import { conflict, notFound, type SessionUser } from '../http/errors';
import { HtrDocument, HtrLine, type IHtrLine, HtrWriter } from '../models';

/* ------------------------------------------------------------- validation */

export const DOC_ID = /^D[a-f0-9]{10}$/;
export const LINE_ID = /^D[a-f0-9]{10}-p\d{3}-l\d{3}$/;
export const WRITER_ID = /^W\d{3}$/;
const LINE_IMAGE = /^lines\/p\d{3}-l\d{3}\.png$/;
/** Snapshot of the exact crop a person verified; never overwritten by re-segmentation. */
const VERIFIED_IMAGE = /^verified\/D[a-f0-9]{10}-p\d{3}-l\d{3}\.png$/;
const PAGE_IMAGE = /^page-\d{3}\.jpg$/;

/** Absolute path of a file inside the annotation workspace, refusing anything that could escape it. */
export function workFile(docId: string, rel: string): string {
  if (!DOC_ID.test(docId) || !(LINE_IMAGE.test(rel) || PAGE_IMAGE.test(rel) || VERIFIED_IMAGE.test(rel))) throw notFound('Image');
  return path.join(config.htr.workDir, docId, rel);
}

/** Character-level Levenshtein distance. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const A = [...a];
  const B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length]!;
}

/* ----------------------------------------------------------------- import */

interface DocJson {
  docId: string;
  writerId: string;
  source: string;
  segmenter: string;
  pages: {
    page: number;
    image: string;
    width: number;
    height: number;
    skewDeg: number;
    lineHeight: number;
    lines: {
      lineId: string;
      index: number;
      box: number[];
      flags: string[];
      image: string;
      draft?: { text: string; model: string; meanLogprob: number; minProb: number };
    }[];
  }[];
}

/**
 * Load every doc.json written by `python -m gradewise_htr.ingest` into MongoDB.
 * Idempotent: geometry and model drafts are refreshed, but a person's
 * transcription, status, flags and history are never touched.
 */
export interface ImportResult {
  documents: number;
  lines: number;
  newLines: number;
  removedLines: number;
  orphanedVerified: number;
}
export async function importWorkspace(): Promise<ImportResult> {
  const root = config.htr.workDir;
  if (!existsSync(root)) return { documents: 0, lines: 0, newLines: 0, removedLines: 0, orphanedVerified: 0 };
  let documents = 0;
  let lines = 0;
  let newLines = 0;
  let removedLines = 0;
  let orphanedVerified = 0;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !DOC_ID.test(entry.name)) continue;
    const file = path.join(root, entry.name, 'doc.json');
    if (!existsSync(file)) continue;
    const doc = JSON.parse(await readFile(file, 'utf8')) as DocJson;
    if (doc.docId !== entry.name || !WRITER_ID.test(doc.writerId)) continue;
    await HtrDocument.updateOne(
      { docId: doc.docId },
      {
        $set: {
          writerId: doc.writerId,
          source: doc.source,
          segmenter: doc.segmenter,
          pages: doc.pages.map(({ page, image, width, height, skewDeg, lineHeight }) => ({ page, image, width, height, skewDeg, lineHeight })),
        },
      },
      { upsert: true },
    );
    await HtrWriter.updateOne({ writerId: doc.writerId }, { $setOnInsert: { writerId: doc.writerId } }, { upsert: true });
    // Lines a person has decided on keep their geometry and their verified crop snapshot: a new segmentation
    // must never re-pair a human transcription with a different image.
    const touched = new Set(
      (await HtrLine.find({ docId: doc.docId, 'history.0': { $exists: true } }, { lineId: 1 }).lean()).map((l) => l.lineId),
    );
    const allIds = doc.pages.flatMap((p) => p.lines.map((l) => l.lineId));
    const ops = doc.pages.flatMap((p) =>
      p.lines
        .filter((l) => LINE_ID.test(l.lineId) && LINE_IMAGE.test(l.image) && !touched.has(l.lineId))
        .map((l) => ({
          updateOne: {
            filter: { lineId: l.lineId },
            update: {
              $set: {
                docId: doc.docId,
                writerId: doc.writerId,
                page: p.page,
                index: l.index,
                box: l.box,
                segFlags: l.flags,
                image: l.image,
                ...(l.draft ? { draft: l.draft } : {}),
              },
              $setOnInsert: { status: 'pending', transcription: null, flags: [], history: [] },
            },
            upsert: true,
          },
        })),
    );
    if (ops.length) {
      const r = await HtrLine.bulkWrite(ops, { ordered: false });
      newLines += r.upsertedCount;
    }
    // After re-segmentation, drop old lines nobody has touched. Lines a person verified are kept even
    // if the new segmentation no longer produces them, and are reported so they can be checked.
    const current = allIds;
    const gone = await HtrLine.deleteMany({ docId: doc.docId, lineId: { $nin: current }, status: 'pending', 'history.0': { $exists: false } });
    removedLines += gone.deletedCount;
    orphanedVerified += await HtrLine.countDocuments({ docId: doc.docId, lineId: { $nin: current } });
    documents += 1;
    lines += allIds.length;
  }
  return { documents, lines, newLines, removedLines, orphanedVerified };
}

/* ------------------------------------------------------------------ reads */

const emptyCounts = (): HtrStatusCounts => ({ pending: 0, approved: 0, rejected: 0, unreadable: 0 });

async function countsBy(field: 'docId' | 'writerId'): Promise<Map<string, HtrStatusCounts>> {
  const rows = await HtrLine.aggregate<{ _id: { key: string; status: keyof HtrStatusCounts }; n: number }>([
    { $group: { _id: { key: `$${field}`, status: '$status' }, n: { $sum: 1 } } },
  ]);
  const out = new Map<string, HtrStatusCounts>();
  for (const r of rows) {
    const c = out.get(r._id.key) ?? emptyCounts();
    c[r._id.status] = r.n;
    out.set(r._id.key, c);
  }
  return out;
}

export function toLineDTO(l: IHtrLine): HtrLineDTO {
  return {
    lineId: l.lineId,
    docId: l.docId,
    writerId: l.writerId,
    page: l.page,
    index: l.index,
    box: [l.box[0] ?? 0, l.box[1] ?? 0, l.box[2] ?? 0, l.box[3] ?? 0],
    segFlags: l.segFlags,
    draft: l.draft,
    transcription: l.transcription,
    status: l.status,
    flags: l.flags as HtrLineDTO['flags'],
    verifiedByName: l.verifiedByName,
    verifiedAt: l.verifiedAt ? l.verifiedAt.toISOString() : null,
    draftEdits: l.draftEdits,
  };
}

async function listReleases(): Promise<HtrRelease[]> {
  const dir = config.htr.releaseDir;
  if (!existsSync(dir)) return [];
  const out: HtrRelease[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name, 'release.json');
    if (!e.isDirectory() || !existsSync(f)) continue;
    const r = JSON.parse(await readFile(f, 'utf8')) as { name: string; createdAt: string; lines: number; writers: number };
    out.push({ name: r.name, createdAt: r.createdAt, lines: r.lines, writers: r.writers });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function overview(): Promise<HtrOverview> {
  const [writers, docs, byDoc, byWriter, draftModels] = await Promise.all([
    HtrWriter.find().sort({ writerId: 1 }).lean(),
    HtrDocument.find().sort({ writerId: 1, docId: 1 }).lean(),
    countsBy('docId'),
    countsBy('writerId'),
    HtrLine.aggregate<{ _id: string; model: string | null }>([{ $group: { _id: '$docId', model: { $max: '$draft.model' } } }]),
  ]);
  const modelByDoc = new Map(draftModels.map((d) => [d._id, d.model]));
  const documents: HtrDocumentSummary[] = docs.map((d) => ({
    docId: d.docId,
    writerId: d.writerId,
    pages: d.pages.length,
    counts: byDoc.get(d.docId) ?? emptyCounts(),
    draftModel: modelByDoc.get(d.docId) ?? null,
  }));
  const totals = emptyCounts();
  for (const c of byWriter.values()) for (const k of Object.keys(totals) as (keyof HtrStatusCounts)[]) totals[k] += c[k];
  return {
    writers: writers.map((w) => ({
      writerId: w.writerId,
      consent: {
        recorded: w.consent.recorded,
        note: w.consent.note,
        recordedByName: w.consent.recordedByName,
        recordedAt: w.consent.recordedAt ? w.consent.recordedAt.toISOString() : null,
      },
      documents: documents.filter((d) => d.writerId === w.writerId).length,
      pages: documents.filter((d) => d.writerId === w.writerId).reduce((a, d) => a + d.pages, 0),
      counts: byWriter.get(w.writerId) ?? emptyCounts(),
    })),
    documents,
    totals,
    releases: await listReleases(),
  };
}

export async function documentDetail(docId: string): Promise<HtrDocumentDetail> {
  if (!DOC_ID.test(docId)) throw notFound('Document');
  const doc = await HtrDocument.findOne({ docId }).lean();
  if (!doc) throw notFound('Document');
  const lines = await HtrLine.find({ docId }).sort({ page: 1, index: 1 }).lean();
  const counts = emptyCounts();
  for (const l of lines) counts[l.status] += 1;
  return {
    document: {
      docId,
      writerId: doc.writerId,
      pages: doc.pages.length,
      counts,
      draftModel: lines.find((l) => l.draft)?.draft?.model ?? null,
    },
    pages: doc.pages.map((p) => ({
      page: p.page,
      width: p.width,
      height: p.height,
      lines: lines.filter((l) => l.page === p.page).map((l) => toLineDTO(l as IHtrLine)),
    })),
  };
}

export async function pageImagePath(docId: string, page: number): Promise<string> {
  const doc = await HtrDocument.findOne({ docId }, { pages: 1 }).lean();
  const meta = doc?.pages.find((p) => p.page === page);
  if (!meta) throw notFound('Page');
  return workFile(docId, meta.image);
}

export async function lineImagePath(lineId: string): Promise<string> {
  if (!LINE_ID.test(lineId)) throw notFound('Line');
  const line = await HtrLine.findOne({ lineId }, { docId: 1, image: 1, verifiedImage: 1 }).lean();
  if (!line) throw notFound('Line');
  return workFile(line.docId, line.verifiedImage ?? line.image);
}

/* ----------------------------------------------------------------- writes */

export async function updateLine(lineId: string, input: HtrLineUpdate, user: SessionUser): Promise<HtrLineDTO> {
  if (!LINE_ID.test(lineId)) throw notFound('Line');
  const line = await HtrLine.findOne({ lineId });
  if (!line) throw notFound('Line');
  // Stored verbatim: only surrounding whitespace is trimmed. Spelling, case and punctuation are never changed.
  const text = input.status === 'approved' ? (input.transcription ?? '').replace(/\s+/g, ' ').trim() : (input.transcription?.trim() || null);
  const now = new Date();
  if (!line.verifiedImage) {
    const rel = `verified/${line.lineId}.png`;
    await mkdir(path.join(config.htr.workDir, line.docId, 'verified'), { recursive: true });
    await copyFile(workFile(line.docId, line.image), workFile(line.docId, rel));
    line.verifiedImage = rel;
  }
  line.set({
    status: input.status,
    transcription: text,
    flags: [...new Set(input.flags)],
    verifiedBy: input.status === 'pending' ? null : user.id,
    verifiedByName: input.status === 'pending' ? null : user.name,
    verifiedAt: input.status === 'pending' ? null : now,
    draftEdits: input.status === 'approved' && line.draft ? levenshtein(line.draft.text, text ?? '') : null,
  });
  line.history.push({ status: input.status, transcription: text, flags: [...new Set(input.flags)], by: user.id as never, byName: user.name, at: now });
  await line.save();
  return toLineDTO(line.toObject() as IHtrLine);
}

export async function setConsent(writerId: string, input: HtrConsentUpdate, user: SessionUser): Promise<void> {
  if (!WRITER_ID.test(writerId)) throw notFound('Writer');
  const r = await HtrWriter.updateOne(
    { writerId },
    {
      $set: {
        consent: {
          recorded: input.recorded,
          note: input.note,
          recordedBy: input.recorded ? user.id : null,
          recordedByName: input.recorded ? user.name : null,
          recordedAt: input.recorded ? new Date() : null,
        },
      },
    },
  );
  if (r.matchedCount === 0) throw notFound('Writer');
}

/**
 * Freeze a training release: approved lines of consenting writers, never lines flagged as personal data.
 * Releases are immutable; images are copied so later edits cannot silently change an experiment's data.
 */
export async function createRelease(name: string, user: SessionUser) {
  const dir = path.join(config.htr.releaseDir, name);
  if (existsSync(dir)) throw conflict(`Release "${name}" already exists; releases are immutable`);
  const consenting = new Set((await HtrWriter.find({ 'consent.recorded': true }, { writerId: 1 }).lean()).map((w) => w.writerId));
  const approved = await HtrLine.find({ status: 'approved' }).sort({ writerId: 1, docId: 1, page: 1, index: 1 }).lean();
  const excluded = { noConsent: 0, personalData: 0 };
  const keep = approved.filter((l) => {
    if (!consenting.has(l.writerId)) return (excluded.noConsent += 1), false;
    if (l.flags.includes('pii')) return (excluded.personalData += 1), false;
    return true;
  });
  if (keep.length === 0) throw conflict('No approved lines from writers with recorded consent yet');
  const tmp = `${dir}.tmp-${Date.now()}`;
  await mkdir(path.join(tmp, 'images'), { recursive: true });
  const rows: string[] = [];
  const perWriter: Record<string, number> = {};
  for (const l of keep) {
    const rel = `images/${l.lineId}.png`;
    await copyFile(workFile(l.docId, l.verifiedImage ?? l.image), path.join(tmp, rel));
    perWriter[l.writerId] = (perWriter[l.writerId] ?? 0) + 1;
    rows.push(
      JSON.stringify({
        id: `gradewise-hw/${l.lineId}`,
        dataset: 'gradewise-hw',
        split: 'all',
        image: rel,
        text: l.transcription,
        writer: l.writerId,
        group: l.writerId,
        doc: l.docId,
        page: l.page,
        box: l.box,
        flags: l.flags,
        segFlags: l.segFlags,
        verified: { byName: l.verifiedByName, at: l.verifiedAt },
        draft: l.draft ? { model: l.draft.model, text: l.draft.text, meanLogprob: l.draft.meanLogprob, minProb: l.draft.minProb } : null,
        draftEdits: l.draftEdits,
      }),
    );
  }
  await writeFile(path.join(tmp, 'manifest.jsonl'), `${rows.join('\n')}\n`, 'utf8');
  const meta = {
    name,
    createdAt: new Date().toISOString(),
    createdByName: user.name,
    lines: keep.length,
    writers: Object.keys(perWriter).length,
    perWriter,
    excluded,
    rule: 'status=approved AND writer consent recorded AND not flagged pii',
  };
  await writeFile(path.join(tmp, 'release.json'), JSON.stringify(meta, null, 2), 'utf8');
  await rename(tmp, dir);
  return meta;
}

/* ----------------------------------------------------------- model status */

export async function modelStatus(): Promise<HtrModelStatus> {
  let service: HtrModelStatus['service'] = { online: false, model: null, calibrated: null };
  try {
    const res = await fetch(`${config.htr.serviceUrl}/health`, { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      const h = (await res.json()) as { model?: string; calibrated?: boolean };
      service = { online: true, model: h.model ?? null, calibrated: h.calibrated ?? null };
    }
  } catch {
    // offline: reported as such
  }
  const readCard = async (dir: string): Promise<HtrModelStatus['card']> => {
    const file = path.join(dir, 'model_card.json');
    if (!existsSync(file)) return null;
    const parsed = HtrModelCardSchema.safeParse(JSON.parse(await readFile(file, 'utf8')));
    return parsed.success ? parsed.data : null;
  };
  const card = await readCard(config.htr.modelDir);
  // Only describe the fast model when the running service actually uses the cascade.
  const fastCard = service.model?.startsWith('cascade[') ? await readCard(config.htr.fastModelDir) : null;
  return { engine: config.htr.engine, service, card, fastCard, verifiedLines: await HtrLine.countDocuments({ status: 'approved' }) };
}
