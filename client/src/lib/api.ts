import { ApiErrorSchema } from '@gradewise/shared';
import type { AssessmentImportResponse, UploadFields, UploadResponse } from '@gradewise/shared';

export const API_BASE = '/api';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface FieldIssue {
  path: string;
  message: string;
}

/** Field-level problems from a VALIDATION error, if the server sent any. */
export function validationIssues(err: unknown): FieldIssue[] {
  if (!(err instanceof ApiRequestError) || err.code !== 'VALIDATION' || !Array.isArray(err.details)) return [];
  const issues: FieldIssue[] = [];
  for (const d of err.details as unknown[]) {
    if (d && typeof d === 'object' && 'message' in d) {
      const rec = d as { path?: unknown; message: unknown };
      const path = Array.isArray(rec.path) ? rec.path.join('.') : String(rec.path ?? '');
      issues.push({ path, message: String(rec.message) });
    }
  }
  return issues;
}

export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Paths whose 401 means "bad credentials / not signed in yet", not "session expired". */
const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/me'];

let unauthorizedHandler: () => void = () => {
  if (!['/login', '/register'].includes(window.location.pathname)) {
    window.location.assign('/login');
  }
};

export function setUnauthorizedHandler(fn: () => void): void {
  unauthorizedHandler = fn;
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function csrfHeaders(method: string): Record<string, string> {
  return MUTATING.has(method) ? { 'X-Requested-With': 'gradewise' } : {};
}

function toError(status: number, body: unknown, fallback: string): ApiRequestError {
  const parsed = ApiErrorSchema.safeParse(body);
  if (parsed.success) {
    const { code, message, details } = parsed.data.error;
    return new ApiRequestError(status, code, message, details);
  }
  return new ApiRequestError(status, 'UNKNOWN', fallback);
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  signal?: AbortSignal;
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  let url = `${API_BASE}${path}`;
  if (opts.query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.query)) if (v !== undefined) qs.set(k, String(v));
    const s = qs.toString();
    if (s) url += `?${s}`;
  }

  const headers: Record<string, string> = { Accept: 'application/json', ...csrfHeaders(method) };
  const init: RequestInit = { method, credentials: 'include', headers };
  if (opts.signal) init.signal = opts.signal;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiRequestError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.');
  }

  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await readBody(res)) as T;
  }

  const err = toError(res.status, await readBody(res), `Request failed (${res.status})`);
  if (res.status === 401 && !AUTH_PATHS.includes(path)) unauthorizedHandler();
  throw err;
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query']) => request<T>('GET', path, query ? { query } : {}),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body === undefined ? {} : { body }),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
};

export interface UploadHandle<T = UploadResponse> {
  promise: Promise<T>;
  abort: () => void;
}

/** Multipart POST via XMLHttpRequest so the browser can report byte progress. */
function sendForm<T>(path: string, form: FormData, failure: string, onProgress?: (fraction: number) => void): UploadHandle<T> {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<T>((resolve, reject) => {
    xhr.open('POST', `${API_BASE}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'gradewise');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new ApiRequestError(0, 'NETWORK', `${failure}. Check your connection and try again.`));
    xhr.onabort = () => reject(new ApiRequestError(0, 'ABORTED', 'Cancelled.'));
    xhr.onload = () => {
      let body: unknown;
      try {
        body = JSON.parse(xhr.responseText) as unknown;
      } catch {
        body = undefined;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as T);
        return;
      }
      if (xhr.status === 401) unauthorizedHandler();
      reject(toError(xhr.status, body, `${failure} (${xhr.status})`));
    };
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}

export function uploadSubmissions(
  assessmentId: string,
  files: File[],
  fields: Partial<UploadFields>,
  onProgress?: (fraction: number) => void,
): UploadHandle {
  const form = new FormData();
  for (const f of files) form.append('files', f, f.name);
  if (fields.mode) form.append('mode', fields.mode);
  if (fields.studentName) form.append('studentName', fields.studentName);
  if (fields.studentId) form.append('studentId', fields.studentId);
  return sendForm<UploadResponse>(`/assessments/${assessmentId}/submissions`, form, 'Upload failed', onProgress);
}

/** Sends the question paper and answer key to be read into a draft assessment (nothing is saved). */
export function importAssessmentFiles(questionPaper: File, answerKey: File, onProgress?: (fraction: number) => void): UploadHandle<AssessmentImportResponse> {
  const form = new FormData();
  form.append('questionPaper', questionPaper, questionPaper.name);
  form.append('answerKey', answerKey, answerKey.name);
  return sendForm<AssessmentImportResponse>('/assessments/import', form, 'Reading the papers failed', onProgress);
}
