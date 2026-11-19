import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { isValidObjectId, Types } from 'mongoose';
import multer from 'multer';
import { z, ZodError } from 'zod';
import { config } from '../config';
import { logger } from '../logger';
import { User } from '../models';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}
export const notFound = (what = 'Resource') => new HttpError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (message: string) => new HttpError(409, 'CONFLICT', message);
export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'VALIDATION', message, details);

/** Parse with a zod schema; failures become a 400 with field-level details. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw zodToHttp(result.error);
  return result.data;
}
function zodToHttp(error: ZodError): HttpError {
  const details = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  return new HttpError(400, 'VALIDATION', details[0]?.message ?? 'Invalid request', details);
}

/** Route params that are not valid ids are treated as "not found", never as server errors. */
export function oid(value: unknown, what = 'Resource'): Types.ObjectId {
  if (typeof value !== 'string' || !isValidObjectId(value) || value.length !== 24) throw notFound(what);
  return new Types.ObjectId(value);
}

/* ------------------------------------------------------------- sessions */

export const SESSION_COOKIE = 'gw_session';
const SESSION_DAYS = 7;

export interface SessionUser {
  id: Types.ObjectId;
  name: string;
  email: string;
}
declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

export function setSessionCookie(res: Response, userId: string): void {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: `${SESSION_DAYS}d` });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: SESSION_DAYS * 24 * 3600 * 1000,
    path: '/',
  });
}
export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.isProd, path: '/' });
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
  if (!token) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  let userId: string;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (typeof payload === 'string' || typeof payload.sub !== 'string') throw new Error('bad token');
    userId = payload.sub;
  } catch {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.');
  }
  const user = await User.findById(userId).lean();
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  req.user = { id: user._id, name: user.name, email: user.email };
  next();
};

/** The authenticated teacher. Only call inside routes behind `requireAuth`. */
export function me(req: Request): SessionUser {
  if (!req.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  return req.user;
}

/**
 * CSRF guard: browsers cannot add a custom header to a cross-site form post or
 * simple request, so requiring one on every state-changing call blocks CSRF
 * (together with the SameSite=Lax session cookie).
 */
export const csrfGuard: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'gradewise') {
    throw new HttpError(403, 'FORBIDDEN', 'Missing request header');
  }
  next();
};

/* ---------------------------------------------------------- error handler */

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  let http: HttpError;
  if (err instanceof HttpError) {
    http = err;
  } else if (err instanceof ZodError) {
    http = zodToHttp(err);
  } else if (err instanceof multer.MulterError) {
    http =
      err.code === 'LIMIT_FILE_SIZE'
        ? new HttpError(413, 'PAYLOAD_TOO_LARGE', 'A file is larger than the 20 MB limit')
        : new HttpError(400, 'VALIDATION', err.code === 'LIMIT_FILE_COUNT' ? 'Too many files in one upload' : 'Upload could not be read');
  } else if ((err as { type?: string }).type === 'entity.too.large') {
    http = new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request is too large');
  } else if ((err as { type?: string }).type === 'entity.parse.failed') {
    http = new HttpError(400, 'VALIDATION', 'Request body is not valid JSON');
  } else {
    logger.error({ err: err instanceof Error ? (err.stack ?? err.message) : String(err), path: req.path, method: req.method }, 'unhandled error');
    http = new HttpError(500, 'INTERNAL', 'Something went wrong on the server');
  }
  if (res.headersSent) return;
  res.status(http.status).json({ error: { code: http.code, message: http.message, ...(http.details !== undefined ? { details: http.details } : {}) } });
}
