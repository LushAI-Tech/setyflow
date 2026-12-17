import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Alert, Button, TextField } from '@setlist/design-system'
import { AuthLayout } from '../components/AuthLayout'
import { PasswordField } from '../components/PasswordField'
import { useLoginMutation } from '../api/auth'
import { ApiError } from '../lib/api'
import { type Errors, hasErrors, validateLogin } from '../lib/validation'

export function LoginPage() {
  const login = useLoginMutation()
  const location = useLocation()
  // From a band's invite link.
  const joining = (location.state as { joining?: string } | null)?.joining

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors<'email' | 'password'>>({})
  const [formError, setFormError] = useState<string | null>(null)
  // Stay disabled after success too, while the route guard redirects.
  const submitting = login.isPending || login.isSuccess

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateLogin({ email, password })
    setErrors(nextErrors)
    setFormError(null)
    if (hasErrors(nextErrors)) return

    // On success the mutation updates the /auth/me cache, the auth store
    // follows, and the route guard redirects (back to where the user came
    // from, or home).
    login.mutate(
      { email: email.trim(), password },
      {
        onError: (error) => {
          if (error instanceof ApiError) {
            setErrors(error.fieldErrors)
            setFormError(error.message)
          } else {
            setFormError('Something went wrong. Please try again.')
          }
        },
      },
    )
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
      subtitle={joining ? `Then you’ll join ${joining}.` : 'Good to see you again.'}
      footer={
        <>
          New to Setyflow?{' '}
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
        {/* Keeps where they were going, and takes along the email they typed. */}
        <Link
          to="/forgot-password"
          state={{ ...(location.state as object | null), email: email.trim() }}
          className="-mt-2 self-end text-sm text-white/80 underline-offset-4 hover:text-white hover:underline"
        >
          Forgot password?
        </Link>

        <Button type="submit" size="lg" fullWidth className="mt-2" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  )
}
