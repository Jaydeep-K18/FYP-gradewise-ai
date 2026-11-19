import mongoose from 'mongoose';
import { config } from './config';
import { logger } from './logger';

mongoose.set('strictQuery', true);

/** Connect with retries so the API and worker can start before the database is ready. */
export async function connectDb(uri: string = config.mongoUri, maxWaitMs = 120_000): Promise<void> {
  const started = Date.now();
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
      logger.info({ attempt }, 'MongoDB connected');
      return;
    } catch (err) {
      if (Date.now() - started > maxWaitMs) {
        throw new Error(
          `Could not connect to MongoDB after ${Math.round(maxWaitMs / 1000)}s. ` +
            'Start the dev database with "npm run db" or set MONGODB_URI.',
          { cause: err },
        );
      }
      if (attempt === 1) logger.warn('Waiting for MongoDB…');
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}
