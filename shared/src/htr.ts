import { z } from 'zod';
import { zIsoDate } from './common';

/**
 * Handwriting dataset annotation (GradeWise-HW).
 *
 * A line enters a training release ONLY when a person has approved its
 * transcription, the line is not flagged as containing personal data, and the
 * writer's consent has been recorded. Model drafts are suggestions, never labels.
 */

export const HtrLineStatusSchema = z.enum(['pending', 'approved', 'rejected', 'unreadable']);
export type HtrLineStatus = z.infer<typeof HtrLineStatusSchema>;

/**
 * Annotator flags.
 * - math:    the line is mainly a formula / symbols (kept, but reported separately)
 * - pii:     contains a name, roll number or other identifier (never exported)
 * - struck:  struck-through text was left out of the transcription
 * - partial: segmentation cut the line; the transcription covers only what is visible
 */
export const HtrLineFlagSchema = z.enum(['math', 'pii', 'struck', 'partial']);
export type HtrLineFlag = z.infer<typeof HtrLineFlagSchema>;

export const HtrDraftSchema = z.object({
  text: z.string(),
  model: z.string(),
  /** Mean token log-probability of the draft. Uncalibrated. */
  meanLogprob: z.number(),
  minProb: z.number(),
});
export type HtrDraft = z.infer<typeof HtrDraftSchema>;

export const HtrLineSchema = z.object({
  lineId: z.string(),
  docId: z.string(),
  writerId: z.string(),
  page: z.number(),
  index: z.number(),
  /** [x, y, w, h] in pixels on the stored (deskewed) page image. */
  box: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  /** Flags set by the automatic segmenter, e.g. "no_detector_support". */
  segFlags: z.array(z.string()),
  draft: HtrDraftSchema.nullable(),
  transcription: z.string().nullable(),
  status: HtrLineStatusSchema,
  flags: z.array(HtrLineFlagSchema),
  verifiedByName: z.string().nullable(),
  verifiedAt: zIsoDate.nullable(),
  /** Character edits between the model draft and the approved transcription. */
  draftEdits: z.number().nullable(),
});
export type HtrLine = z.infer<typeof HtrLineSchema>;

/** PATCH /api/htr/lines/:lineId */
export const HtrLineUpdateSchema = z
  .object({
    status: HtrLineStatusSchema,
    transcription: z.string().max(500).optional(),
    flags: z.array(HtrLineFlagSchema).max(4).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.status === 'approved' && !(v.transcription ?? '').trim()) {
      ctx.addIssue({ code: 'custom', path: ['transcription'], message: 'Type the text before approving the line' });
    }
  });
export type HtrLineUpdate = z.infer<typeof HtrLineUpdateSchema>;

export const HtrStatusCountsSchema = z.object({
  pending: z.number(),
  approved: z.number(),
  rejected: z.number(),
  unreadable: z.number(),
});
export type HtrStatusCounts = z.infer<typeof HtrStatusCountsSchema>;

export const HtrConsentSchema = z.object({
  recorded: z.boolean(),
  note: z.string(),
  recordedByName: z.string().nullable(),
  recordedAt: zIsoDate.nullable(),
});
export type HtrConsent = z.infer<typeof HtrConsentSchema>;

export const HtrWriterSummarySchema = z.object({
  writerId: z.string(),
  consent: HtrConsentSchema,
  documents: z.number(),
  pages: z.number(),
  counts: HtrStatusCountsSchema,
});
export type HtrWriterSummary = z.infer<typeof HtrWriterSummarySchema>;

export const HtrDocumentSummarySchema = z.object({
  docId: z.string(),
  writerId: z.string(),
  pages: z.number(),
  counts: HtrStatusCountsSchema,
  draftModel: z.string().nullable(),
});
export type HtrDocumentSummary = z.infer<typeof HtrDocumentSummarySchema>;

export const HtrReleaseSchema = z.object({
  name: z.string(),
  createdAt: zIsoDate,
  lines: z.number(),
  writers: z.number(),
});
export type HtrRelease = z.infer<typeof HtrReleaseSchema>;

/** GET /api/htr/overview */
export const HtrOverviewSchema = z.object({
  writers: z.array(HtrWriterSummarySchema),
  documents: z.array(HtrDocumentSummarySchema),
  totals: HtrStatusCountsSchema,
  releases: z.array(HtrReleaseSchema),
});
export type HtrOverview = z.infer<typeof HtrOverviewSchema>;

export const HtrPageSchema = z.object({
  page: z.number(),
  width: z.number(),
  height: z.number(),
  lines: z.array(HtrLineSchema),
});
export type HtrPage = z.infer<typeof HtrPageSchema>;

/** GET /api/htr/documents/:docId */
export const HtrDocumentDetailSchema = z.object({
  document: HtrDocumentSummarySchema,
  pages: z.array(HtrPageSchema),
});
export type HtrDocumentDetail = z.infer<typeof HtrDocumentDetailSchema>;

/** PUT /api/htr/writers/:writerId/consent */
export const HtrConsentUpdateSchema = z.object({
  recorded: z.boolean(),
  note: z.string().trim().max(300).default(''),
});
export type HtrConsentUpdate = z.infer<typeof HtrConsentUpdateSchema>;

/** POST /api/htr/releases */
export const HtrReleaseCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9._-]{1,40}$/, 'Use 2-41 lower-case letters, digits, ".", "_" or "-"'),
});
export type HtrReleaseCreate = z.infer<typeof HtrReleaseCreateSchema>;

/** One measured result of the deployed recogniser (written by `python -m gradewise_htr.publish`). */
export const HtrModelEvaluationSchema = z.object({
  dataset: z.string(),
  split: z.string(),
  lines: z.number(),
  cer: z.number(),
  wer: z.number(),
  contentCer: z.number(),
  cerCi95: z.tuple([z.number(), z.number()]).nullable(),
  baselineModel: z.string().nullable(),
  baselineCer: z.number().nullable(),
  baselineWer: z.number().nullable(),
});
export type HtrModelEvaluation = z.infer<typeof HtrModelEvaluationSchema>;

export const HtrModelCardSchema = z.object({
  version: z.string(),
  baseModel: z.string(),
  trainedOn: z.string(),
  createdAt: zIsoDate,
  calibrated: z.boolean(),
  cpuSecondsPerLine: z.number().nullable(),
  evaluation: z.array(HtrModelEvaluationSchema),
});
export type HtrModelCard = z.infer<typeof HtrModelCardSchema>;

/** GET /api/htr/model */
export const HtrModelStatusSchema = z.object({
  engine: z.enum(['htr', 'gemini-vision']),
  service: z.object({ online: z.boolean(), model: z.string().nullable(), calibrated: z.boolean().nullable() }),
  card: HtrModelCardSchema.nullable(),
  /** First-pass model of the small→base cascade, when one is deployed. */
  fastCard: HtrModelCardSchema.nullable().optional(),
  verifiedLines: z.number(),
});
export type HtrModelStatus = z.infer<typeof HtrModelStatusSchema>;
