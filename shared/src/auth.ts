import { z } from 'zod';
import { zIsoDate, zObjectId } from './common';

export const RegisterInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const LoginInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const UserSchema = z.object({
  id: zObjectId,
  name: z.string(),
  email: z.string(),
  role: z.literal('teacher'),
  createdAt: zIsoDate,
});
export type User = z.infer<typeof UserSchema>;

/** POST /api/auth/register, POST /api/auth/login, GET /api/auth/me */
export const AuthResponseSchema = z.object({ user: UserSchema });
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
