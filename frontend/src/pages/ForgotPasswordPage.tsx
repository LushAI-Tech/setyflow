import { type FormEvent, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Alert, Button, TextField } from '@setlist/design-system'
import { useForgotPasswordMutation } from '../api/auth'
import { AuthLayout } from '../components/AuthLayout'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { type Errors, hasErrors, validateForgotPassword } from '../lib/validation'

/** Asks for an email address and sends a reset link there. */
export function ForgotPasswordPage() {
  const forgot = useForgotPasswordMutation()
  const location = useLocation()
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '')
  const [errors, setErrors] = useState<Errors<'email'>>({})

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateForgotPassword({ email })
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) return
    forgot.mutate(
      { email: email.trim() },
      { onError: (error) => error instanceof ApiError && setErrors(error.fieldErrors) },
    )
  }

  return (
    <AuthLayout
      eyebrow="It happens"
      headline={
        <>
          Back on stage
          <br />
          in a minute
        </>
      }
      blurb="Your setlists, songs and bands are all still here. Pick a new password and carry on."
      title={forgot.isSuccess ? 'Check your email' : 'Forgot your password?'}
      subtitle={forgot.isSuccess ? 'The link works once, for 1 hour.' : 'Enter your email and we’ll send you a link to choose a new one.'}
      footer={
        <Link to="/login" state={location.state} className="font-medium text-white underline-offset-4 hover:underline">
          Back to log in
        </Link>
      }
    >
      {forgot.isSuccess ? (
        <div role="status" className="mt-8 flex flex-col gap-5 text-white/80">
          <p className="wrap-anywhere">
            If <strong className="font-medium text-white">{email.trim()}</strong> has an account, a reset link is on its way. It can take a few minutes. Check your spam folder too.
          </p>
          <Button variant="outline" size="lg" fullWidth onClick={() => forgot.reset()}>
            Send again or change email
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
          {forgot.error && !errors.email && <Alert>{errorMessage(forgot.error)}</Alert>}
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
          <Button type="submit" size="lg" fullWidth className="mt-2" disabled={forgot.isPending}>
            {forgot.isPending ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
