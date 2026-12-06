/**
 * Copies every collection from one MongoDB database to the one in MONGODB_URI, keeping document ids,
 * then creates the app's indexes there. Used to move the local development data (accounts, assessments,
 * graded papers, audit log) into MongoDB Atlas. Uploaded scans stay in the private storage folder
 * (STORAGE_DRIVER=local), which both databases share.
 *
 * Usage: npm run db:copy -w server [-- --from mongodb://127.0.0.1:27027/gradewise]
 * Refuses to write into a database that already holds documents.
 */
import mongoose from 'mongoose';
import { config } from '../src/config';
import '../src/models';

const argIndex = process.argv.indexOf('--from');
const from = argIndex > 0 ? process.argv[argIndex + 1]! : 'mongodb://127.0.0.1:27027/gradewise';
const to = config.mongoUri;
const hide = (s: string) => s.replace(/\/\/[^@/]+@/, '//<user>:<password>@');

if (from === to) throw new Error('Source and target are the same database.');

const source = await mongoose.createConnection(from, { serverSelectionTimeoutMS: 10_000 }).asPromise();
await mongoose.connect(to, { serverSelectionTimeoutMS: 15_000 });
const target = mongoose.connection.db!;
console.log(`from ${hide(from)}\nto   ${to.startsWith('mongodb+srv://') ? 'MongoDB Atlas' : hide(to)} (database "${target.databaseName}")\n`);

const names = (await source.db!.listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.'));
for (const name of names) {
  if ((await target.collection(name).estimatedDocumentCount()) > 0) {
    throw new Error(`Target collection "${name}" already has documents; nothing was copied. Use an empty database.`);
  }
}

for (const name of names) {
  const cursor = source.db!.collection(name).find();
  let batch: unknown[] = [];
  let copied = 0;
  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length === 500) {
      await target.collection(name).insertMany(batch as never[], { ordered: false });
      copied += batch.length;
      batch = [];
    }
  }
  if (batch.length) {
    await target.collection(name).insertMany(batch as never[], { ordered: false });
    copied += batch.length;
  }
  const check = await target.collection(name).countDocuments();
  console.log(`${name.padEnd(22)} ${String(copied).padStart(6)} copied, ${check} in target`);
}

await mongoose.connection.syncIndexes();
console.log('\nIndexes created for all app collections.');
await source.close();
await mongoose.disconnect();
