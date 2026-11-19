/**
 * Development database: an embedded MongoDB with data persisted in .data/mongo.
 * Lets the project run locally with no MongoDB installation. The first run
 * downloads the MongoDB server binary (a few hundred MB) from mongodb.org.
 * Not for production — set MONGODB_URI to a managed database there.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dbPath = path.join(repoRoot, '.data', 'mongo');
const port = Number(process.env.DEV_DB_PORT ?? 27027);
mkdirSync(dbPath, { recursive: true });

console.log(`[db] starting embedded MongoDB on port ${port} (data: ${dbPath})`);
console.log('[db] the first run downloads the MongoDB binary and can take a few minutes');

const server = await MongoMemoryServer.create({
  instance: { port, dbPath, storageEngine: 'wiredTiger', dbName: 'gradewise' },
});
console.log(`[db] ready at ${server.getUri('gradewise')}`);

const stop = async () => {
  // doCleanup:false keeps the data directory for the next run.
  await server.stop({ doCleanup: false, force: false });
  process.exit(0);
};
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
setInterval(() => undefined, 1 << 30);
