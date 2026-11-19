/**
 * Load the handwriting annotation workspace (doc.json files written by
 * `python -m gradewise_htr.ingest segment|draft`) into MongoDB.
 * Idempotent: refreshes geometry and model drafts, never a person's transcription or decision.
 *   npm run htr:import -w server
 */
import { connectDb, disconnectDb } from '../src/db';
import { importWorkspace } from '../src/services/htrDataset';

await connectDb();
console.log(await importWorkspace());
await disconnectDb();
