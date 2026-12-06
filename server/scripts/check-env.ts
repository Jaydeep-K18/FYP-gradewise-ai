/**
 * Checks the local configuration without printing any secret:
 * environment values, the MongoDB connection, the Gemini key and the handwriting service.
 * Usage: npm run check:env -w server
 */
import mongoose from 'mongoose';
import { GoogleGenAI } from '@google/genai';
import { config } from '../src/config';

let failed = false;
const ok = (msg: string) => console.log(`  OK    ${msg}`);
const bad = (msg: string) => {
  failed = true;
  console.log(`  FAIL  ${msg}`);
};
const hide = (s: string) => s.replace(/\/\/[^@/]+@/, '//<user>:<password>@');

console.log('GradeWise configuration check\n');

// JWT secret
if (!process.env.JWT_SECRET) bad('JWT_SECRET is not set: sessions would use the insecure development secret');
else if (process.env.JWT_SECRET.length < 32) bad('JWT_SECRET is shorter than 32 characters');
else ok(`JWT_SECRET set (${process.env.JWT_SECRET.length} characters)`);

// MongoDB
try {
  const started = Date.now();
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 15_000 });
  await mongoose.connection.db!.admin().ping();
  const db = mongoose.connection.db!;
  const where = config.mongoUri.startsWith('mongodb+srv://') ? 'MongoDB Atlas' : hide(config.mongoUri);
  const collections = (await db.listCollections().toArray()).length;
  ok(`MongoDB connected (${where}, database "${db.databaseName}", ${collections} collections, ${Date.now() - started} ms)`);
  await mongoose.disconnect();
} catch (err) {
  bad(`MongoDB: ${hide(String((err as Error).message)).slice(0, 240)}`);
  if (/querySrv|ENOTFOUND/.test(String(err))) console.log('        The cluster address does not exist: copy a fresh connection string from Atlas (Connect → Drivers).');
  if (/whitelist|not allowed|timed out|Server selection/i.test(String(err))) console.log('        In Atlas → Network Access, add your current IP address.');
  if (/auth/i.test(String(err))) console.log('        Check the database user and password (special characters must be URL-encoded).');
}

// Gemini
if (!config.ai.geminiApiKey) bad('GEMINI_API_KEY is not set: every answer would go to manual marking');
else {
  try {
    const ai = new GoogleGenAI({ apiKey: config.ai.geminiApiKey });
    const model = config.ai.gradingModels[0]!;
    const r = await ai.models.generateContent({ model, contents: 'Reply with the single word OK.' });
    if (r.text?.trim()) ok(`Gemini key works (model ${model})`);
    else bad(`Gemini returned an empty reply (model ${model})`);
  } catch (err) {
    bad(`Gemini: ${String((err as Error).message).slice(0, 200)}`);
  }
}

// Handwriting service
try {
  const res = await fetch(`${config.htr.serviceUrl}/health`, { signal: AbortSignal.timeout(5000) });
  if (res.ok) ok(`Handwriting service online (${config.htr.serviceUrl})`);
  else bad(`Handwriting service answered ${res.status}`);
} catch {
  console.log(`  --    Handwriting service not running yet (${config.htr.serviceUrl}); start it with "npm run htr"`);
}

console.log(failed ? '\nSome checks failed.' : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
