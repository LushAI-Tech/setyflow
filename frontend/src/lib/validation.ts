/**
 * Client-side checks for instant feedback. They mirror the backend's rules
 * (backend/src/auth/auth.schemas.ts); the backend stays the source of truth.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type Errors<K extends string> = Partial<Record<K, string>>

function emailError(email: string) {
  if (!email.trim()) return 'Enter your email address.'
  return EMAIL_PATTERN.test(email.trim()) ? undefined : 'Enter a valid email address.'
}

function newPasswordError(password: string) {
  if (password.length < 8) return 'Password must be at least 8 characters.'
  return password.length > 256 ? 'Password must be at most 256 characters.' : undefined
}

/** Only the fields that have an error. */
const onlyErrors = <K extends string>(errors: Errors<K>) =>
  Object.fromEntries(Object.entries(errors).filter(([, message]) => message)) as Errors<K>

export const validateForgotPassword = (input: { email: string }) => onlyErrors<'email'>({ email: emailError(input.email) })

export const validateResetPassword = (input: { password: string }) => onlyErrors<'password'>({ password: newPasswordError(input.password) })

export function validateLogin(input: { email: string; password: string }) {
  const errors: Errors<'email' | 'password'> = {}
  const email = emailError(input.email)
  if (email) errors.email = email
  if (!input.password) errors.password = 'Enter your password.'
  return errors
}

export function validateSignUp(input: { displayName: string; email: string; password: string }) {
  const errors: Errors<'displayName' | 'email' | 'password'> = {}
  const name = input.displayName.trim()
  if (!name) errors.displayName = 'Enter your name.'
  else if (name.length > 100) errors.displayName = 'Name must be at most 100 characters.'
  return onlyErrors({ ...errors, email: emailError(input.email), password: newPasswordError(input.password) })
}

export const hasErrors = (errors: object) => Object.keys(errors).length > 0
