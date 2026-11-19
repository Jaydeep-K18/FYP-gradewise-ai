/**
 * Maintenance: put every in-flight job back in the queue immediately.
 * Use after stopping a worker abruptly, instead of waiting for job leases to expire.
 *   npx tsx scripts/release-jobs.ts
 */
import { connectDb, disconnectDb } from '../src/db';
import { Job, Submission } from '../src/models';

await connectDb();
const stuck = await Job.find({ status: 'processing' }).select('submission');
await Job.updateMany({ status: { $in: ['processing', 'queued'] } }, { $set: { status: 'queued', lockedBy: null, lockedUntil: null, runAfter: new Date() } });
await Submission.updateMany({ _id: { $in: stuck.map((j) => j.submission) } }, { $set: { status: 'queued' } });
console.log(`released ${stuck.length} in-flight job(s); queued now: ${await Job.countDocuments({ status: 'queued' })}`);
await disconnectDb();
