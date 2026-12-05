import type { z } from 'zod';

/**
 * Vendor-neutral AI provider interface.
 *
 * The pipeline owns the prompts and the output schemas; a provider only has to
 * turn "system + parts + schema" into a validated object. Swapping vendors
 * means writing one new class that implements `AiProvider`.
 */
export type AiTask = 'extraction' | 'second_read' | 'grading';

export type AiPart =
  | { type: 'text'; text: string }
  | { type: 'file'; mimeType: string; data: Buffer; name: string };

export interface StructuredRequest<T> {
  task: AiTask;
  system: string;
  parts: AiPart[];
  /** Output contract. The provider must return data that parses with this schema. */
  schema: z.ZodType<T>;
  temperature?: number;
  /**
   * Skip the first model in the task's fallback chain. Used to make a repeated
   * call more independent (a different model where one is available).
   */
  variant?: number;
}

export interface StructuredResult<T> {
  data: T;
  provider: string;
  model: string;
  /** Exact model build that served the request, when the provider reports it (Gemini: modelVersion). */
  modelVersion?: string;
}

export interface AiProvider {
  readonly name: string;
  /** True for the mock provider. Mock output is labelled everywhere it is shown. */
  readonly isMock: boolean;
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

export type AiErrorKind =
  /** No API key configured: grading is switched off and answers go to the teacher for manual marking. */
  | 'not_configured'
  | 'rate_limited'
  | 'unavailable'
  | 'timeout'
  | 'invalid_output'
  | 'blocked'
  | 'auth'
  | 'bad_request';

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
    options?: { cause?: unknown; retryAfterMs?: number },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'AiError';
    this.retryAfterMs = options?.retryAfterMs;
  }
  readonly retryAfterMs?: number;

  /** Transient failures: the job should be retried later rather than marked failed. */
  get retryable(): boolean {
    return this.kind === 'rate_limited' || this.kind === 'unavailable' || this.kind === 'timeout';
  }
}
