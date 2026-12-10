import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Alert, Button, TextField } from '@setlist/design-system'
import { AuthLayout } from '../components/AuthLayout'
import { PasswordField } from '../components/PasswordField'
import { ApiError } from '../lib/api'
import { type Errors, hasErrors, validateLogin } from '../lib/validation'
import { useAuthStore } from '../stores/auth-store'

export function LoginPage() {
  const login = useAuthStore((s) => s.login)
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors<'email' | 'password'>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateLogin({ email, password })
    setErrors(nextErrors)
    setFormError(null)
    if (hasErrors(nextErrors)) return

    setSubmitting(true)
    try {
      // On success the store flips to "authenticated" and the route guard
      // redirects (back to where the user came from, or home).
      await login({ email: email.trim(), password })
    } catch (error) {
      if (error instanceof ApiError) {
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
      eyebrow="Welcome back"
      headline={
        <>
          Your next show
          <br />
          starts here
        </>
      }
      blurb="Pick up where your band left off: setlists, keys and tempos, all in sync before you hit the stage."
      title="Log in"
      subtitle="Good to see you again."
      footer={
        <>
          New to Setlist?{' '}
          <Link
            to="/signup"
            state={location.state}
            className="font-medium text-white underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
        {formError && <Alert>{formError}</Alert>}

        <TextField
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@band.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />

        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />

        <Button type="submit" size="lg" fullWidth className="mt-2" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  )
}
