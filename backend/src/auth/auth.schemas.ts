import { z } from 'zod';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address'));

export const signUpSchema = z.object({
  email,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(256, 'Password must be at most 256 characters'),
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(100, 'Display name must be at most 100 characters'),
});
export type SignUpDto = z.infer<typeof signUpSchema>;

export const loginSchema = z.object({
  email,
  // No length rules on login: they'd tell an attacker about the policy, and a
  // wrong password is rejected either way.
  password: z.string().min(1, 'Enter your password').max(4096),
});
export type LoginDto = z.infer<typeof loginSchema>;

/** The token from a verification link. */
export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'The link is incomplete').max(200),
});
export type VerifyEmailDto = z.infer<typeof verifyEmailSchema>;
