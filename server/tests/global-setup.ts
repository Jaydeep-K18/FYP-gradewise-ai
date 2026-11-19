import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

/** One throw-away MongoDB and one temp storage folder for the whole test run. */
export default async function setup() {
  const mongo = await MongoMemoryServer.create();
  const storageDir = mkdtempSync(path.join(os.tmpdir(), 'gradewise-test-'));
  process.env.MONGODB_URI = mongo.getUri('gradewise_test');
  process.env.STORAGE_DIR = storageDir;
  return async () => {
    await mongo.stop();
    rmSync(storageDir, { recursive: true, force: true });
  };
}
