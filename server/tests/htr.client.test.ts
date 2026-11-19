import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { callHtrService, HtrServiceError } from '../src/pipeline/htr';

/**
 * The worker's HTTP client for htr-service. Reading a long paper on a CPU can take many minutes, so the
 * client must wait for HTR_TIMEOUT_MS (not fetch's fixed 300 s header timeout), send the multipart scan
 * and the token, and report a timeout as a retryable service error.
 */
const PORT = 18101;
let server: Server;
let seen: { contentType: string; token: string | undefined; bytes: number }[] = [];
const htr = config.htr as { serviceUrl: string; timeoutMs: number; token: string };
const saved = { ...htr };

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      seen.push({ contentType: req.headers['content-type'] ?? '', token: req.headers['x-htr-token'] as string | undefined, bytes: Buffer.concat(chunks).length });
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

  it('reports a service that does not answer in time as a retryable error', async () => {
    Object.assign(htr, { serviceUrl: `http://127.0.0.1:${PORT}/slow?delay=1500&x=`, timeoutMs: 300, token: '' });
    const err = await callHtrService(file).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HtrServiceError);
    expect((err as HtrServiceError).permanent).toBe(false);
    expect((err as Error).message).toMatch(/no response within/);
  });
});
