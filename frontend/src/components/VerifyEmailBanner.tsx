import { useLocation } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@setlist/design-system'
import { meQueryOptions, useSendVerificationEmail } from '../api/auth'
import { errorMessage } from '../lib/errors'
import { useAuthStore } from '../stores/auth-store'

/** Across the top of every page until the user's email is verified. */
export function VerifyEmailBanner() {
  const user = useAuthStore((s) => s.user)
  const { pathname } = useLocation()
  // The profile page says the same beside the email itself.
  if (!user || user.emailVerified || pathname === '/profile') return null
  return <Banner email={user.email} />
}

function Banner({ email }: { email: string }) {
  const send = useSendVerificationEmail()
  // Coming back from opening the link in another tab: go away at once.
  useQuery({ ...meQueryOptions, refetchOnWindowFocus: send.isSuccess ? 'always' : true })

  return (
    <section aria-label="Verify your email" className="relative border-b border-white/10 bg-violet/15">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-6">
        <p className="min-w-0 flex-1 text-sm wrap-anywhere text-white/85" role="status">
          {send.error
            ? errorMessage(send.error)
            : send.isSuccess
              ? `We sent a link to ${email}. If it isn’t there, check your spam folder.`
              : 'Please verify your email, so we know it’s really yours.'}
        </p>
        <Button variant="outline" size="sm" className="shrink-0" disabled={send.isPending} onClick={() => send.mutate()}>
          {send.isPending ? 'Sending…' : send.isSuccess ? 'Send again' : 'Verify email'}
        </Button>
      </div>
    </section>
  )
}
