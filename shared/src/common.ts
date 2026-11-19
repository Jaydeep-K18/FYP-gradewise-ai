import { z } from 'zod';

/** Marks are awarded in half-mark steps everywhere in the system. */
export const MARK_STEP = 0.5;

export const isMarkStep = (n: number): boolean =>
  Number.isFinite(n) && Math.abs(n / MARK_STEP - Math.round(n / MARK_STEP)) < 1e-9;

/** Round to the nearest half mark. */
export const roundToMarkStep = (n: number): number => Math.round(n / MARK_STEP) * MARK_STEP;

/** Sum that avoids floating-point drift on half-mark values. */
export const sumMarks = (values: number[]): number =>
  Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;

export const zObjectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
export const zIsoDate = z.string();
export const zMarks = z
  .number()
  .min(0, 'Marks cannot be negative')
  .max(1000)
  .refine(isMarkStep, 'Marks must be in steps of 0.5');

/** Error body returned by every failing API route. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Upload limits, enforced by the server and mirrored in the client UI. */
export const UPLOAD_LIMITS = {
  maxFileBytes: 20 * 1024 * 1024,
  maxFilesPerRequest: 60,
  maxPagesPerSubmission: 40,
  acceptedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const,
  acceptedExtensions: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'] as const,
};
