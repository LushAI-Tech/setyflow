import { Link, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { buttonClasses, GradientBackground, LogoMark } from '@setlist/design-system'
import { verifyEmailQueryOptions } from '../api/auth'
import { errorMessage } from '../lib/errors'
import { useAuthStore } from '../stores/auth-store'

/** Opened by the link in a verification email, signed in or not. */
export function VerifyEmailPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const user = useAuthStore((s) => s.user)
  const verify = useQuery({ ...verifyEmailQueryOptions(token), enabled: !!token })

  // Opened a second time: the link is used up, but it did its job.
  const verified = verify.isSuccess || (verify.isError && user?.emailVerified)
  const title = verified ? 'Email verified' : !token || verify.isError ? 'This link didn’t work' : 'Verifying your email…'
  const text = verified
    ? `${verify.data?.email ?? user?.email} is confirmed.`
    : !token
      ? 'It looks incomplete. Open it from the email again, or ask for a new one on your profile.'
      : verify.isError
        ? `${errorMessage(verify.error)}. You can send a new one from your profile.`.replace('..', '.')
        : 'This takes a moment.'

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-ink px-4 text-white">
      <GradientBackground />
      <div className="relative z-10 flex w-full max-w-md flex-col items-center rounded-3xl border border-white/10 bg-white/[0.06] px-6 py-12 text-center">
        <LogoMark />
        <div role="status">
          <h1 className="mt-6 text-2xl font-medium">{title}</h1>
          <p className="mt-2 wrap-anywhere text-white/70">{text}</p>
        </div>
        {(verified || !token || verify.isError) && (
          <Link to={user && !verified ? '/profile' : user ? '/' : '/login'} className={buttonClasses({ className: 'mt-8' })}>
            {user && !verified ? 'Go to your profile' : user ? 'Continue to Setyflow' : 'Log in'}
          </Link>
        )}
      </div>
    </main>
  )
}
