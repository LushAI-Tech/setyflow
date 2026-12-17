import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Alert, Button, buttonClasses } from '@setlist/design-system'
import { useResetPasswordMutation } from '../api/auth'
import { AuthLayout } from '../components/AuthLayout'
import { PasswordField } from '../components/PasswordField'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { type Errors, hasErrors, validateResetPassword } from '../lib/validation'

/** Opened by the link in a password reset email, signed in or not. */
export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const navigate = useNavigate()
  const reset = useResetPasswordMutation()
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors<'password'>>({})

  // A 400 about the link itself, not about the password typed.
  const badLink = !token || (reset.error instanceof ApiError && reset.error.status === 400 && !reset.error.fieldErrors.password)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateResetPassword({ password })
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) return
    reset.mutate(
      { token, password },
      {
        onSuccess: () => navigate('/', { replace: true }),
        onError: (error) => error instanceof ApiError && setErrors(error.fieldErrors),
      },
    )
  }

  return (
    <AuthLayout
      eyebrow="Almost there"
      headline={
        <>
          New password,
          <br />
          same setlists
        </>
      }
      blurb="Choose something you’ll remember. You’ll be signed in here, and signed out on every other device."
      title={badLink ? 'This link didn’t work' : 'Choose a new password'}
      subtitle={badLink ? 'It may have expired, been used already, or be incomplete.' : 'You’ll be signed out on your other devices.'}
      footer={
        <Link to="/login" className="font-medium text-white underline-offset-4 hover:underline">
          Back to log in
        </Link>
      }
    >
      {badLink ? (
        <Link to="/forgot-password" className={buttonClasses({ size: 'lg', fullWidth: true, className: 'mt-8' })}>
          Send a new link
        </Link>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
          {reset.error && !errors.password && <Alert>{errorMessage(reset.error)}</Alert>}
          <PasswordField
            label="New password"
            name="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            hint="Use 8 or more characters. A short phrase is easy to remember."
          />
          <Button type="submit" size="lg" fullWidth className="mt-2" disabled={reset.isPending || reset.isSuccess}>
            {reset.isPending || reset.isSuccess ? 'Saving…' : 'Save and log in'}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
