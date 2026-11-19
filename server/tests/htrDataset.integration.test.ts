import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { connectDb, disconnectDb } from '../src/db';

/** Dataset rules: verified lines survive re-segmentation; releases contain only approved, consented, non-PII lines. */
const app = createApp();
const H = { 'X-Requested-With': 'gradewise' };
const htr = config.htr as { workDir: string; releaseDir: string };
const saved = { ...htr };
let tmp: string;

const DOC = 'Dabcdef0123';
const lineId = (i: number) => `${DOC}-p001-l${String(i).padStart(3, '0')}`;
function writeDoc(n: number, marker = 1, writerId = 'W001') {
  const dir = path.join(htr.workDir, DOC);
  mkdirSync(path.join(dir, 'lines'), { recursive: true });
  writeFileSync(path.join(dir, 'page-001.jpg'), Buffer.from([0xff, 0xd8, 0xff]));
  const lines = Array.from({ length: n }, (_, k) => {
    const rel = `lines/p001-l${String(k + 1).padStart(3, '0')}.png`;
    writeFileSync(path.join(dir, rel), Buffer.from([0x89, 0x50, 0x4e, 0x47, marker]));
    return { lineId: lineId(k + 1), index: k + 1, box: [10, 10 + k * 50, 500, 40], flags: [], image: rel, draft: { text: `draft ${k + 1}`, model: 'm1', meanLogprob: -0.2, minProb: 0.5 } };
  });
  writeFileSync(
    path.join(dir, 'doc.json'),
    JSON.stringify({ docId: DOC, writerId, source: 'gradewise-hw', segmenter: 't', pages: [{ page: 1, image: 'page-001.jpg', width: 1000, height: 1400, skewDeg: 0, lineHeight: 40, lines }] }),
  );
}

beforeAll(async () => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'gw-htr-'));
  htr.workDir = path.join(tmp, 'work');
  htr.releaseDir = path.join(tmp, 'releases');
  await connectDb(process.env.MONGODB_URI);
  await mongoose.connection.dropDatabase();
});
afterAll(async () => {
  Object.assign(htr, saved);
  rmSync(tmp, { recursive: true, force: true });
  await disconnectDb();
});

describe('handwriting dataset', () => {
  it('imports, verifies, survives re-segmentation and releases only eligible lines', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').set(H).send({ name: 'Annotator', email: 'ann@example.test', password: 'correct-horse-9' });
    writeDoc(3);
    expect((await agent.post('/api/htr/import').set(H)).body).toMatchObject({ documents: 1, lines: 3, newLines: 3 });

    // Approving needs text; text is stored verbatim (misspelling kept), with the edit distance from the draft.
    expect((await agent.patch(`/api/htr/lines/${lineId(1)}`).set(H).send({ status: 'approved', transcription: '  ' })).status).toBe(400);
    const ok = await agent.patch(`/api/htr/lines/${lineId(1)}`).set(H).send({ status: 'approved', transcription: 'the recieve  line', flags: [] });
    expect(ok.body.line).toMatchObject({ status: 'approved', transcription: 'the recieve line', verifiedByName: 'Annotator' });
    expect(ok.body.line.draftEdits).toBeGreaterThan(0);
    await agent.patch(`/api/htr/lines/${lineId(2)}`).set(H).send({ status: 'approved', transcription: 'Roll no 21CS045', flags: ['pii'] });

    // Images are private and path-checked.
    expect((await agent.get(`/api/htr/lines/${lineId(1)}/image`)).status).toBe(200);
    expect((await request(app).get(`/api/htr/lines/${lineId(1)}/image`)).status).toBe(401);
    expect((await agent.get('/api/htr/lines/..%2F..%2Fsecret/image')).status).toBe(404);

    // Re-segmentation now yields one (different) line 1 crop: untouched line 3 is removed, verified lines 1-2
    // keep their geometry and the crop that was verified.
    writeDoc(1, 2);
    const re = (await agent.post('/api/htr/import').set(H)).body;
    expect(re).toMatchObject({ removedLines: 1, orphanedVerified: 1 });
    const detail = (await agent.get(`/api/htr/documents/${DOC}`)).body;
    expect(detail.document.counts).toMatchObject({ approved: 2, pending: 0 });

    // No consent yet → no release.
    expect((await agent.post('/api/htr/releases').set(H).send({ name: 'hw-v1' })).status).toBe(409);
    await agent.put('/api/htr/writers/W001/consent').set(H).send({ recorded: true, note: 'signed form' });
    const rel = await agent.post('/api/htr/releases').set(H).send({ name: 'hw-v1' });
    expect(rel.status).toBe(201);
    expect(rel.body).toMatchObject({ lines: 1, writers: 1, excluded: { personalData: 1, noConsent: 0 } });
    const manifest = readFileSync(path.join(htr.releaseDir, 'hw-v1', 'manifest.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(manifest).toHaveLength(1);
    expect(manifest[0]).toMatchObject({ text: 'the recieve line', writer: 'W001', dataset: 'gradewise-hw' });
    // The released image is the snapshot taken at approval, not the re-segmented crop.
    expect([...readFileSync(path.join(htr.releaseDir, 'hw-v1', manifest[0].image))].at(-1)).toBe(1);
    // Releases are immutable.
    expect((await agent.post('/api/htr/releases').set(H).send({ name: 'hw-v1' })).status).toBe(409);
  });
});
