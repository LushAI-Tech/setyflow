import { type ReactNode, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, buttonClasses, GradientBackground, LogoMark } from '@setlist/design-system'
import { bandInviteQueryOptions, bandThemeLabel, joinBandQueryOptions } from '../api/bands'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { useAuthStore } from '../stores/auth-store'

/**
 * A band's invite link. Signed out, it leads to sign-up or login and joins on
 * the way back, as they chose to; signed in, it asks first, so that opening a
 * link never joins a band by itself.
 */
export function JoinBandPage() {
  const { token = '' } = useParams()
  const { pathname, state } = useLocation()
  const status = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)
  const [joining, setJoining] = useState(() => (state as { join?: boolean } | null)?.join === true)
  const invite = useQuery(bandInviteQueryOptions(token))
  const join = useQuery({ ...joinBandQueryOptions(token), enabled: joining && !!user })

  if (join.isSuccess) return <Navigate to={`/my-bands/${join.data.bandId}`} replace />

  if (invite.isError) {
    const gone = invite.error instanceof ApiError && [400, 404].includes(invite.error.status)
    return (
      <Card>
        <h1 className="mt-6 text-2xl font-medium">{gone ? 'This invite link doesn’t work anymore' : 'Couldn’t open the invite'}</h1>
        <p className="mt-2 text-white/70">{gone ? 'Ask someone in the band for a new one.' : errorMessage(invite.error)}</p>
        {gone ? (
          <Link to="/" className={buttonClasses({ className: 'mt-8' })}>Go to Setyflow</Link>
        ) : (
          <Button className="mt-8" onClick={() => void invite.refetch()}>Try again</Button>
        )}
      </Card>
    )
  }

  if (invite.isPending || status === 'unknown' || join.isFetching) {
    return (
      <Card>
        <p role="status" className="mt-6 text-white/70">{join.isFetching ? 'Joining the band…' : 'Opening the invite…'}</p>
      </Card>
    )
  }

  const band = invite.data
  // Back here after signing up or logging in, and join.
  const authState = { from: pathname, fromState: { join: true }, joining: band.name }
  return (
    <Card cover={band.coverImageUrl}>
      <p className="mt-6 text-sm text-white/60">You’re invited to join</p>
      <h1 className="mt-1 text-3xl font-medium wrap-anywhere">{band.name}</h1>
      <p className="mt-2 text-sm text-white/60">
        {bandThemeLabel(band.theme)} · {band.memberCount} {band.memberCount === 1 ? 'member' : 'members'}
      </p>
      {join.isError && <Alert className="mt-6 w-full text-left">{errorMessage(join.error)}</Alert>}
      {user ? (
        <>
          <Button
            size="lg"
            fullWidth
            className="mt-8"
            onClick={() => {
              if (joining) void join.refetch()
              else setJoining(true)
            }}
          >
            Join the band
          </Button>
          <p className="mt-4 text-sm wrap-anywhere text-white/60">You’re signed in as {user.displayName}.</p>
        </>
      ) : (
        <>
          <Link to="/signup" state={authState} className={buttonClasses({ size: 'lg', fullWidth: true, className: 'mt-8' })}>
            Sign up and join
          </Link>
          <p className="mt-5 text-sm text-white/60">
            Already have an account?{' '}
            <Link to="/login" state={authState} className="font-medium text-white underline-offset-4 hover:underline">
              Log in to join
            </Link>
          </p>
        </>
      )}
    </Card>
  )
}

function Card({ cover, children }: { cover?: string | null; children: ReactNode }) {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-ink px-4 py-8 text-white">
      <GradientBackground />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-white/[0.06] text-center">
        {cover && <img src={cover} alt="" className="aspect-video w-full object-cover" />}
        <div className="flex flex-col items-center px-6 py-10">
          <LogoMark />
          {children}
        </div>
      </div>
    </main>
  )
}
