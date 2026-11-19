import { aiProviderInfo } from './ai';
import { connectDb, disconnectDb } from './db';
import { startWorker } from './jobs/queue';
import { logger } from './logger';

/** Standalone background worker: processes queued answer sheets. Run alongside the API. */
async function main() {
  await connectDb();
  const info = aiProviderInfo();
  if (info.isMock) logger.warn('AI_PROVIDER=mock — evaluations will be mock data, not real AI output');
  const worker = startWorker();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'worker shutting down (finishing current jobs)');
    await worker.stop();
    await disconnectDb();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err: err instanceof Error ? err.message : String(err) }, 'worker failed to start');
  process.exit(1);
});
