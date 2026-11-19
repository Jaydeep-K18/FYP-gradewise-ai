import { LoginInputSchema, RegisterInputSchema } from '@gradewise/shared';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../../config';
import { User } from '../../models';
import { toUserDTO } from '../../services/serialize';
import { clearSessionCookie, conflict, HttpError, me, parse, requireAuth, setSessionCookie } from '../errors';

export const authRouter = Router();

// Slow down password guessing and account spam.
const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts. Wait a few minutes and try again.' } });
  },
});

// A fixed hash to compare against when the email is unknown, so timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = parse(RegisterInputSchema, req.body);
  if (await User.exists({ email: input.email })) throw conflict('An account with this email already exists');
  const user = await User.create({ name: input.name, email: input.email, passwordHash: await bcrypt.hash(input.password, 12) });
  setSessionCookie(res, String(user._id));
  res.status(201).json({ user: toUserDTO(user.toObject()) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const input = parse(LoginInputSchema, req.body);
  const user = await User.findOne({ email: input.email });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'UNAUTHENTICATED', 'Incorrect email or password');
  setSessionCookie(res, String(user._id));
  res.json({ user: toUserDTO(user.toObject()) });
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(me(req).id);
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  res.json({ user: toUserDTO(user.toObject()) });
});
