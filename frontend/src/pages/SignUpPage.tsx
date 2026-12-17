import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Alert, Button, TextField } from '@setlist/design-system'
import { AuthLayout } from '../components/AuthLayout'
import { PasswordField } from '../components/PasswordField'
import { useSignUpMutation } from '../api/auth'
import { ApiError } from '../lib/api'
import { type Errors, hasErrors, validateSignUp } from '../lib/validation'

type Field = 'displayName' | 'email' | 'password'

export function SignUpPage() {
  const signUp = useSignUpMutation()
  const location = useLocation()
  // From a band's invite link.
  const joining = (location.state as { joining?: string } | null)?.joining

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors<Field>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [emailTaken, setEmailTaken] = useState(false)
  // Stay disabled after success too, while the route guard redirects.
  const submitting = signUp.isPending || signUp.isSuccess

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = { displayName: displayName.trim(), email: email.trim(), password }
    const nextErrors = validateSignUp(input)
    setErrors(nextErrors)
    setFormError(null)
    setEmailTaken(false)
    if (hasErrors(nextErrors)) return

    // Signs the new account in; the route guard then redirects into the app.
    signUp.mutate(input, {
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409) {
          setEmailTaken(true)
        } else if (error instanceof ApiError) {
          setErrors(error.fieldErrors)
          setFormError(error.message)
        } else {
          setFormError('Something went wrong. Please try again.')
        }
      },
    })
  }

  return (
    <AuthLayout
      eyebrow="Join Setyflow"
      headline={
        <>
          Build setlists
          <br />
          your band loves
        </>
      }
      blurb="Plan every show in minutes, share it with the whole band, and keep keys and tempos in sync on stage."
      title="Create your account"
      subtitle={joining ? `Then you’ll join ${joining}.` : 'It takes less than a minute.'}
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
