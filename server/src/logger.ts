import pino from 'pino';
import { config } from './config';

/** Structured logger. Secrets and document contents must never be logged. */
export const logger = pino({
  level: config.isTest ? 'silent' : config.logLevel,
  redact: {
    paths: ['req.headers.cookie', 'req.headers.authorization', '*.password', '*.passwordHash', '*.apiKey'],
    remove: true,
  },
  transport: config.isProd || config.isTest ? undefined : { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } },
});
