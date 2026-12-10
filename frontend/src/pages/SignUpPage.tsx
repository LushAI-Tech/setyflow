import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Alert, Button, TextField } from '@setlist/design-system'
import { AuthLayout } from '../components/AuthLayout'
import { PasswordField } from '../components/PasswordField'
import { ApiError } from '../lib/api'
import { type Errors, hasErrors, validateSignUp } from '../lib/validation'
import { useAuthStore } from '../stores/auth-store'

type Field = 'displayName' | 'email' | 'password'

export function SignUpPage() {
  const signUp = useAuthStore((s) => s.signUp)
  const location = useLocation()

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors<Field>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [emailTaken, setEmailTaken] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = { displayName: displayName.trim(), email: email.trim(), password }
    const nextErrors = validateSignUp(input)
    setErrors(nextErrors)
    setFormError(null)
    setEmailTaken(false)
    if (hasErrors(nextErrors)) return

    setSubmitting(true)
    try {
      // Signs the new account in; the route guard then redirects into the app.
      await signUp(input)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setEmailTaken(true)
      } else if (error instanceof ApiError) {
        setErrors(error.fieldErrors)
        setFormError(error.message)
      } else {
        setFormError('Something went wrong. Please try again.')
      }
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Join Setlist"
      headline={
        <>
          Build setlists
          <br />
          your band loves
        </>
      }
      blurb="Plan every show in minutes, share it with the whole band, and keep keys and tempos in sync on stage."
      title="Create your account"
      subtitle="It takes less than a minute."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            state={location.state}
            className="font-medium text-white underline-offset-4 hover:underline"
          >
            Log in
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
        {formError && <Alert>{formError}</Alert>}

        <TextField
          label="Your name"
          name="displayName"
          autoComplete="name"
          placeholder="Alex Rivera"
          maxLength={100}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.displayName}
        />

        <TextField
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@band.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={
            emailTaken ? (
              <>
                An account with this email already exists.{' '}
                <Link
                  to="/login"
                  state={location.state}
                  className="font-medium text-white underline underline-offset-4"
                >
                  Log in instead
                </Link>
              </>
            ) : (
              errors.email
            )
          }
        />

        <PasswordField
          label="Password"
          name="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint="Use 8 or more characters. A short phrase is easy to remember."
        />

        <Button type="submit" size="lg" fullWidth className="mt-2" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  )
}
