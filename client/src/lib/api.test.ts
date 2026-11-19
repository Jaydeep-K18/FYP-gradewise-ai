import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, api, errorMessage, setUnauthorizedHandler, validationIssues } from './api';

function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('api client', () => {
  const fetchMock = vi.fn();
  const onUnauthorized = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setUnauthorizedHandler(onUnauthorized);
  });
  afterEach(() => {
    fetchMock.mockReset();
    onUnauthorized.mockReset();
    vi.unstubAllGlobals();
  });

  it('sends cookies and omits the CSRF header on GET', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    await expect(api.get('/health')).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/health');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['X-Requested-With']).toBeUndefined();
  });

  it('adds the CSRF header and JSON body on mutating requests', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 1 }));
    await api.post('/assessments', { title: 'x' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Requested-With']).toBe('gradewise');
    expect(headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"title":"x"}');
  });

  it('returns undefined for 204 responses', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api.delete('/assessments/1')).resolves.toBeUndefined();
  });

  it('turns an ApiError body into ApiRequestError', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { error: { code: 'VALIDATION', message: 'Bad input', details: [{ path: ['title'], message: 'Enter a title' }] } }),
    );
    const err = await api.post('/assessments', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    const e = err as ApiRequestError;
    expect(e.status).toBe(400);
    expect(e.code).toBe('VALIDATION');
    expect(e.message).toBe('Bad input');
    expect(validationIssues(e)).toEqual([{ path: 'title', message: 'Enter a title' }]);
  });

  it('falls back to a generic error when the body is not an ApiError', async () => {
    fetchMock.mockResolvedValue(new Response('<html>oops</html>', { status: 502 }));
    const e = (await api.get('/dashboard').catch((x: unknown) => x)) as ApiRequestError;
    expect(e.status).toBe(502);
    expect(e.code).toBe('UNKNOWN');
    expect(errorMessage(e)).toContain('502');
  });

  it('reports network failures as status 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const e = (await api.get('/dashboard').catch((x: unknown) => x)) as ApiRequestError;
    expect(e.status).toBe(0);
    expect(e.code).toBe('NETWORK');
  });

  it('calls the unauthorized handler on 401, except for auth endpoints', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in' } }));
    await api.get('/dashboard').catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    await api.get('/auth/me').catch(() => undefined);
    await api.post('/auth/login', {}).catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('serialises query parameters and skips undefined ones', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}));
    await api.get('/assessments/1/review-queue', { status: 'pending', level: undefined });
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('/api/assessments/1/review-queue?status=pending');
  });
});
