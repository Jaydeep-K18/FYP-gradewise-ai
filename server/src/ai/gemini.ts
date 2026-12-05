import { ApiError, GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { config } from '../config';
import { logger } from '../logger';
import { AiError, type AiPart, type AiProvider, type AiTask, type StructuredRequest, type StructuredResult } from './types';

/** Keeps requests under the provider's per-minute quota (per process). */
class RateLimiter {
  private readonly stamps: number[] = [];
  private chain: Promise<void> = Promise.resolve();
  constructor(private readonly perMinute: number) {}

  acquire(): Promise<void> {
    const next = this.chain.then(() => this.waitTurn());
    this.chain = next.catch(() => undefined);
    return next;
  }
  private async waitTurn(): Promise<void> {
    for (;;) {
      const now = Date.now();
      while (this.stamps.length > 0 && now - (this.stamps[0] ?? 0) >= 60_000) this.stamps.shift();
      if (this.stamps.length < this.perMinute) {
        this.stamps.push(now);
        return;
      }
      await sleep(60_000 - (now - (this.stamps[0] ?? now)) + 50);
    }
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** How long an overloaded model is skipped before it is tried again. */
const MODEL_COOLDOWN_MS = 90_000;

/** Requests larger than this are sent through the Files API instead of inline. */
const INLINE_LIMIT_BYTES = 14 * 1024 * 1024;

/** Convert a zod schema into the JSON Schema subset Gemini's structured output accepts. */
export function toProviderSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: 'draft-2020-12' }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

function parseRetryDelay(message: string): number | undefined {
  const m = /retry in ([\d.]+)s|"retryDelay":\s*"([\d.]+)s"/i.exec(message);
  const secs = m ? Number(m[1] ?? m[2]) : NaN;
  return Number.isFinite(secs) ? Math.ceil(secs * 1000) : undefined;
}

function classify(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof ApiError) {
    const short = message.slice(0, 300);
    if (err.status === 429) return new AiError('rate_limited', `AI quota reached: ${short}`, { cause: err, retryAfterMs: parseRetryDelay(message) });
    if (err.status === 401 || err.status === 403) return new AiError('auth', 'The AI provider rejected the API key', { cause: err });
    if (err.status === 400 || err.status === 404) return new AiError('bad_request', `AI request rejected: ${short}`, { cause: err });
    if (err.status >= 500) return new AiError('unavailable', `AI provider unavailable (${err.status})`, { cause: err });
  }
  if (/abort|timed? ?out|ETIMEDOUT|deadline/i.test(message)) return new AiError('timeout', 'AI request timed out', { cause: err });
  if (/fetch failed|ECONNRESET|ENOTFOUND|EAI_AGAIN|socket|network/i.test(message)) {
    return new AiError('unavailable', 'Could not reach the AI provider', { cause: err });
  }
  return new AiError('unavailable', `AI request failed: ${message.slice(0, 200)}`, { cause: err });
}

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  readonly isMock = false;
  private readonly client: GoogleGenAI;
  private readonly limiter: RateLimiter;
  private readonly coolingUntil = new Map<string, number>();

  constructor(apiKey = config.ai.geminiApiKey) {
    this.client = new GoogleGenAI({ apiKey });
    this.limiter = new RateLimiter(config.ai.requestsPerMinute);
  }

  private modelsFor(task: AiTask, variant = 0): string[] {
    const chain =
      task === 'extraction' ? config.ai.extractionModels : task === 'second_read' ? config.ai.secondReadModels : config.ai.gradingModels;
    if (variant <= 0 || chain.length < 2) return chain;
    const shift = variant % chain.length;
    return [...chain.slice(shift), ...chain.slice(0, shift)];
  }

  private async toContents(parts: AiPart[]) {
    const fileBytes = parts.reduce((n, p) => (p.type === 'file' ? n + p.data.byteLength : n), 0);
    const useFilesApi = fileBytes > INLINE_LIMIT_BYTES;
    const out: Record<string, unknown>[] = [];
    for (const part of parts) {
      if (part.type === 'text') {
        out.push({ text: part.text });
      } else if (useFilesApi) {
        const uploaded = await this.client.files.upload({
          file: new Blob([new Uint8Array(part.data)], { type: part.mimeType }),
          config: { mimeType: part.mimeType },
        });
        out.push({ fileData: { fileUri: uploaded.uri, mimeType: part.mimeType } });
      } else {
        out.push({ inlineData: { mimeType: part.mimeType, data: part.data.toString('base64') } });
      }
    }
    return [{ role: 'user', parts: out }];
  }

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const models = this.modelsFor(request.task, request.variant);
    const responseJsonSchema = toProviderSchema(request.schema);
    const contents = await this.toContents(request.parts).catch((e) => {
      throw classify(e);
    });

    // Skip models that just failed with overload/quota so each call does not pay for the same dead end.
    // If every model is cooling down, try them all anyway rather than failing without an attempt.
    const now = Date.now();
    const available = models.filter((m) => (this.coolingUntil.get(m) ?? 0) <= now);
    const order = available.length > 0 ? available : models;

    let lastError: AiError | null = null;
    for (const model of order) {
      // Per model: one retry for a transient failure, one retry for output that fails validation.
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        await this.limiter.acquire();
        const started = Date.now();
        try {
          const response = await this.client.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction: request.system,
              responseMimeType: 'application/json',
              responseJsonSchema,
              temperature: request.temperature ?? 0,
              httpOptions: { timeout: config.ai.timeoutMs },
              abortSignal: AbortSignal.timeout(config.ai.timeoutMs + 5000),
            },
          });
          const text = response.text;
          if (!text) {
            const reason = response.candidates?.[0]?.finishReason ?? response.promptFeedback?.blockReason ?? 'no content';
            throw new AiError('blocked', `The AI returned no content (${String(reason)})`);
          }
          let json: unknown;
          try {
            json = JSON.parse(text);
          } catch {
            throw new AiError('invalid_output', 'The AI returned text that is not valid JSON');
          }
          const parsed = request.schema.safeParse(json);
          if (!parsed.success) {
            const first = parsed.error.issues[0];
            throw new AiError('invalid_output', `AI output failed validation at ${first?.path.join('.') || '(root)'}: ${first?.message ?? 'invalid'}`);
          }
          logger.debug({ task: request.task, model, ms: Date.now() - started, tokens: response.usageMetadata?.totalTokenCount }, 'ai call ok');
          return { data: parsed.data, provider: this.name, model, ...(response.modelVersion ? { modelVersion: response.modelVersion } : {}) };
        } catch (err) {
          lastError = classify(err);
          logger.warn({ task: request.task, model, attempt, kind: lastError.kind, ms: Date.now() - started }, lastError.message);
          if (lastError.kind === 'auth' || lastError.kind === 'bad_request') throw lastError;
          // Quota errors will not clear by retrying the same model immediately: move to the next one.
          if (lastError.kind === 'rate_limited') {
            this.coolingUntil.set(model, Date.now() + Math.min(10 * 60_000, lastError.retryAfterMs ?? 60_000));
            break;
          }
          if (lastError.retryable && attempt === 2) this.coolingUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
          if (attempt === 1 && lastError.kind === 'unavailable') await sleep(1500);
        }
      }
    }
    throw lastError ?? new AiError('unavailable', 'No AI model is configured');
  }
}
