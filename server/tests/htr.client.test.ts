import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { callHtrService, HtrServiceError, htrTimeoutMs } from '../src/pipeline/htr';

/**
 * The worker's HTTP client for htr-service. Reading a long paper on a CPU can take many minutes, so the
 * client must wait for HTR_TIMEOUT_MS (not fetch's fixed 300 s header timeout), send the multipart scan
 * and the token, and report a timeout as a retryable service error.
 */
const PORT = 18101;
let server: Server;
let seen: { contentType: string; token: string | undefined; bytes: number; requestId: string | undefined }[] = [];
const htr = config.htr as { serviceUrl: string; timeoutMs: number; token: string };
const saved = { ...htr };

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      seen.push({
        contentType: req.headers['content-type'] ?? '',
        token: req.headers['x-htr-token'] as string | undefined,
        bytes: Buffer.concat(chunks).length,
        requestId: req.headers['x-request-id'] as string | undefined,
      });
      const delay = Number(new URL(req.url ?? '/', 'http://x').searchParams.get('delay') ?? 0);
      setTimeout(() => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ model: 'stub', calibrated: true, lowThreshold: 0.7, pages: [] }));
      }, delay);
    });
  });
  await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', r));
});

afterAll(async () => {
  Object.assign(htr, saved);
  await new Promise((r) => server.close(r));
});

const file = { mimeType: 'application/pdf', name: 'paper.pdf', data: Buffer.alloc(2048, 7) };

describe('callHtrService', () => {
  it('waits for a slow service and sends the scan as multipart with the token', async () => {
    seen = [];
    Object.assign(htr, { serviceUrl: `http://127.0.0.1:${PORT}`, timeoutMs: 5000, token: 'tok-123' });
    // The path carries the stub's delay; the client appends /v1/transcribe to the service URL.
    htr.serviceUrl = `http://127.0.0.1:${PORT}/slow?delay=600&x=`;
    const out = await callHtrService(file);
    expect(out.model).toBe('stub');
    expect(seen[0]!.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(seen[0]!.token).toBe('tok-123');
    expect(seen[0]!.bytes).toBeGreaterThan(file.data.length);
  });

  it('tags the request so its progress can be asked for, and reports it as waiting until reading starts', async () => {
    seen = [];
    Object.assign(htr, { serviceUrl: `http://127.0.0.1:${PORT}/slow?delay=50&x=`, timeoutMs: 5000, token: '' });
    const reports: { pagesRead: number; waiting: boolean }[] = [];
    await callHtrService(file, 3, (p) => reports.push(p));
    expect(seen[0]!.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(reports[0]).toEqual({ pagesRead: 0, waiting: true });
  });

  it('reports a service that does not answer in time as a retryable error', async () => {
    Object.assign(htr, { serviceUrl: `http://127.0.0.1:${PORT}/slow?delay=1500&x=`, timeoutMs: 300, token: '' });
    const err = await callHtrService(file).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HtrServiceError);
    expect((err as HtrServiceError).permanent).toBe(false);
    expect((err as Error).message).toMatch(/no response within/);
  });

  it('gives long papers more time than the configured minimum', () => {
    Object.assign(htr, { timeoutMs: 1_800_000 });
    expect(htrTimeoutMs(0)).toBe(1_800_000);              // page count unknown
    expect(htrTimeoutMs(3)).toBe(1_800_000);              // short paper: the configured limit
    expect(htrTimeoutMs(14)).toBe(14 * 5 * 60_000);       // 14 pages: 70 minutes
  });

  it('sends one paper at a time, so a queued paper does not use up its time limit waiting', async () => {
    seen = [];
    Object.assign(htr, { serviceUrl: `http://127.0.0.1:${PORT}/slow?delay=400&x=`, timeoutMs: 600, token: '' });
    const t0 = Date.now();
    // Sent together, these would overlap; one at a time, each gets its own 600 ms.
    const out = await Promise.all([callHtrService(file), callHtrService(file)]);
    expect(out.map((o) => o.model)).toEqual(['stub', 'stub']);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(780);
  });
});
