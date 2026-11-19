import { HtrConsentUpdateSchema, HtrLineUpdateSchema, HtrReleaseCreateSchema } from '@gradewise/shared';
import { Router } from 'express';
import {
  createRelease,
  DOC_ID,
  documentDetail,
  importWorkspace,
  lineImagePath,
  modelStatus,
  overview,
  pageImagePath,
  setConsent,
  updateLine,
} from '../../services/htrDataset';
import { me, notFound, parse } from '../errors';

/** Handwriting dataset annotation (GradeWise-HW). Images are private and served only to signed-in users. */
export const htrRouter = Router();

const sendImage = (res: import('express').Response, file: string) =>
  res.set('Cache-Control', 'private, max-age=3600').sendFile(file, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Image not found' } });
  });

htrRouter.get('/overview', async (_req, res) => {
  res.json(await overview());
});

htrRouter.get('/model', async (_req, res) => {
  res.json(await modelStatus());
});

htrRouter.post('/import', async (_req, res) => {
  res.json(await importWorkspace());
});

htrRouter.get('/documents/:docId', async (req, res) => {
  res.json(await documentDetail(String(req.params.docId)));
});

htrRouter.get('/documents/:docId/pages/:page/image', async (req, res) => {
  const docId = String(req.params.docId);
  const page = Number(req.params.page);
  if (!DOC_ID.test(docId) || !Number.isInteger(page)) throw notFound('Page');
  sendImage(res, await pageImagePath(docId, page));
});

htrRouter.get('/lines/:lineId/image', async (req, res) => {
  sendImage(res, await lineImagePath(String(req.params.lineId)));
});

htrRouter.patch('/lines/:lineId', async (req, res) => {
  const input = parse(HtrLineUpdateSchema, req.body);
  res.json({ line: await updateLine(String(req.params.lineId), input, me(req)) });
});

htrRouter.put('/writers/:writerId/consent', async (req, res) => {
  await setConsent(String(req.params.writerId), parse(HtrConsentUpdateSchema, req.body), me(req));
  res.json(await overview());
});

htrRouter.post('/releases', async (req, res) => {
  const { name } = parse(HtrReleaseCreateSchema, req.body);
  res.status(201).json(await createRelease(name, me(req)));
});
