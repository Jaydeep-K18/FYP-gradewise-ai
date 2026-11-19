import { randomUUID } from 'node:crypto';
import os from 'node:os';
import type { Types } from 'mongoose';
import { AiError } from '../ai/types';
import { config } from '../config';
import { logger } from '../logger';
import { Job, type JobDoc, Submission, WorkerHeartbeat } from '../models';
import { PermanentProcessingError, processSubmission } from '../pipeline/process';

/**
 * Persistent job queue stored in MongoDB.
 *
 * - Jobs survive restarts: state lives in the database, not in memory.
 * - A worker claims a job atomically and holds a time-limited lease; if the
 *   worker dies, the lease expires and another worker picks the job up.
 * - A partial unique index allows only one live job per submission.
 * No Redis or message broker is needed at this project's scale.
 */
const LEASE_MS = 5 * 60_000;
const HEARTBEAT_MS = 10_000;
const POLL_MS = 1000;
export const WORKER_ONLINE_WINDOW_MS = 35_000;

export async function enqueueSubmission(submission: { _id: Types.ObjectId; owner: Types.ObjectId; assessment: Types.ObjectId }): Promise<void> {
  try {
    await Job.create({
      owner: submission.owner,
      assessment: submission.assessment,
      submission: submission._id,
      maxAttempts: config.worker.maxAttempts,
    });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err; // already queued or processing
  }
  await Submission.updateOne({ _id: submission._id }, { $set: { status: 'queued', error: null } });
}

export async function claimNextJob(workerId: string): Promise<JobDoc | null> {
  const now = new Date();
  return Job.findOneAndUpdate(
    {
      $or: [
        { status: 'queued', runAfter: { $lte: now } },
        { status: 'processing', lockedUntil: { $lt: now } }, // lease expired: previous worker died
      ],
    },
    { $set: { status: 'processing', lockedBy: workerId, lockedUntil: new Date(now.getTime() + LEASE_MS) }, $inc: { attempts: 1 } },
    { sort: { runAfter: 1 }, returnDocument: 'after' },
  );
}

function friendlyError(err: unknown): string {
  if (err instanceof AiError) {
    switch (err.kind) {
      case 'rate_limited':
        return 'The AI service quota was reached. Try again later.';
      case 'unavailable':
      case 'timeout':
        return 'The AI service was unavailable. Try again later.';
      case 'auth':
        return 'The AI service rejected the configured API key.';
      case 'blocked':
        return 'The AI service declined to process this document.';
      default:
        return err.message.slice(0, 300);
    }
  }
  if (err instanceof PermanentProcessingError) return err.message;
  return 'Processing failed unexpectedly. Try again.';
}

function isPermanent(err: unknown): boolean {
  if (err instanceof PermanentProcessingError) return true;
  return err instanceof AiError && !err.retryable;
}

/** Run one claimed job to completion, recording success, retry or failure. */
export async function runJob(job: JobDoc, workerId: string): Promise<void> {
  const mine = { _id: job._id, lockedBy: workerId, status: 'processing' as const };
  const keepLease = setInterval(() => {
    void Job.updateOne(mine, { $set: { lockedUntil: new Date(Date.now() + LEASE_MS) } }).catch(() => undefined);
  }, 30_000);
  try {
    await Submission.updateOne({ _id: job.submission }, { $set: { attempts: job.attempts } });
    await processSubmission(String(job.submission));
    await Job.updateOne(mine, { $set: { status: 'completed', completedAt: new Date(), lockedBy: null, lockedUntil: null, lastError: null } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const giveUp = isPermanent(err) || job.attempts >= job.maxAttempts;
    if (giveUp) {
      logger.error({ jobId: String(job._id), attempts: job.attempts, err: message }, 'job failed');
      await Job.updateOne(mine, { $set: { status: 'failed', lockedBy: null, lockedUntil: null, lastError: message.slice(0, 1000) } });
      await Submission.updateOne({ _id: job.submission }, { $set: { status: 'failed', error: friendlyError(err) } });
    } else {
      const hinted = err instanceof AiError ? err.retryAfterMs : undefined;
      const backoff = Math.min(5 * 60_000, hinted ?? 15_000 * 2 ** (job.attempts - 1));
      logger.warn({ jobId: String(job._id), attempts: job.attempts, retryInMs: backoff, err: message }, 'job will be retried');
      await Job.updateOne(mine, {
        $set: { status: 'queued', lockedBy: null, lockedUntil: null, runAfter: new Date(Date.now() + backoff), lastError: message.slice(0, 1000) },
      });
      await Submission.updateOne({ _id: job.submission }, { $set: { status: 'queued' } });
    }
  } finally {
    clearInterval(keepLease);
  }
}

export interface WorkerHandle {
  workerId: string;
  stop(): Promise<void>;
}

/** Start polling for jobs. Used by the standalone worker and, optionally, inside the API process. */
export function startWorker(concurrency = config.worker.concurrency): WorkerHandle {
  const workerId = `${os.hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
  let running = true;

  const beat = () =>
    WorkerHeartbeat.updateOne({ workerId }, { $set: { lastSeenAt: new Date() } }, { upsert: true }).catch((err: unknown) =>
      logger.warn({ err: String(err) }, 'heartbeat failed'),
    );
  void beat();
  const heartbeat = setInterval(() => void beat(), HEARTBEAT_MS);

  const loop = async () => {
    while (running) {
      let job: JobDoc | null = null;
      try {
        job = await claimNextJob(workerId);
      } catch (err) {
        logger.warn({ err: String(err) }, 'could not claim a job');
      }
      if (!job) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        continue;
      }
      await runJob(job, workerId).catch((err: unknown) => logger.error({ err: String(err) }, 'job runner crashed'));
    }
  };
  const loops = Array.from({ length: concurrency }, () => loop());
  logger.info({ workerId, concurrency }, 'worker started');

  return {
    workerId,
    async stop() {
      running = false;
      clearInterval(heartbeat);
      await Promise.all(loops);
      await WorkerHeartbeat.deleteOne({ workerId }).catch(() => undefined);
    },
  };
}

export async function workerStatus(): Promise<{ online: boolean; lastSeenAt: string | null }> {
  const latest = await WorkerHeartbeat.findOne().sort({ lastSeenAt: -1 }).lean();
  if (!latest) return { online: false, lastSeenAt: null };
  return {
    online: Date.now() - latest.lastSeenAt.getTime() < WORKER_ONLINE_WINDOW_MS,
    lastSeenAt: latest.lastSeenAt.toISOString(),
  };
}
