/**
 * Client-side checks for instant feedback. They mirror the backend's rules
 * (backend/src/auth/auth.schemas.ts); the backend stays the source of truth.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type Errors<K extends string> = Partial<Record<K, string>>

export function validateLogin(input: { email: string; password: string }) {
  const errors: Errors<'email' | 'password'> = {}
  if (!input.email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(input.email.trim())) errors.email = 'Enter a valid email address.'
  if (!input.password) errors.password = 'Enter your password.'
  return errors
}

export function validateSignUp(input: { displayName: string; email: string; password: string }) {
  const errors: Errors<'displayName' | 'email' | 'password'> = {}
  const name = input.displayName.trim()
  if (!name) errors.displayName = 'Enter your name.'
  else if (name.length > 100) errors.displayName = 'Name must be at most 100 characters.'
  if (!input.email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(input.email.trim())) errors.email = 'Enter a valid email address.'
  if (input.password.length < 8) errors.password = 'Password must be at least 8 characters.'
  else if (input.password.length > 256) errors.password = 'Password must be at most 256 characters.'
  return errors
}

export const hasErrors = (errors: object) => Object.keys(errors).length > 0
