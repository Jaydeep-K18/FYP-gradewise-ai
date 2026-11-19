import { aiProviderInfo } from './ai';
import { createApp } from './app';
import { config } from './config';
import { connectDb, disconnectDb } from './db';
import { startWorker, type WorkerHandle } from './jobs/queue';
import { logger } from './logger';

async function main() {
  await connectDb();
  const app = createApp();
  const server = app.listen(config.port, () => {
    const ai = aiProviderInfo();
    logger.info({ port: config.port, ai: ai.name, storage: config.storage.driver }, 'GradeWise API listening');
    if (ai.isMock) logger.warn('AI_PROVIDER=mock — evaluations will be mock data, not real AI output');
  });

  // Hosts without a separate worker service can run the worker inside the API process.
  let worker: WorkerHandle | null = null;
  if (process.env.EMBEDDED_WORKER === 'true') worker = startWorker();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'API shutting down');
    server.close();
    await worker?.stop();
    await disconnectDb();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err: err instanceof Error ? err.message : String(err) }, 'API failed to start');
  process.exit(1);
});
