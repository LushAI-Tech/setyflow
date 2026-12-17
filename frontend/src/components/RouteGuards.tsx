import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { GradientBackground, LogoMark } from '@setlist/design-system'
import { useAuthStore } from '../stores/auth-store'

/** Shown while the first `/auth/me` is in flight. */
function SplashScreen() {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-ink text-white">
      <GradientBackground />
      <div className="relative z-10 animate-pulse" role="status" aria-label="Loading">
        <LogoMark />
      </div>
    </main>
  )
}

/** Only for signed-in users; others go to /login and come back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status)
  const loggedOut = useAuthStore((s) => s.loggedOut)
  const location = useLocation()

  if (status === 'unknown') return <SplashScreen />
  if (status === 'anonymous') {
    // After a deliberate logout, don't carry the page over to the next login.
    return <Navigate to="/login" replace state={loggedOut ? undefined : { from: location.pathname }} />
  }
  return children
}

/**
 * Only for signed-out users (login, sign-up). Once signed in, including right
 * after a successful login, it sends the user back to the page that sent
 * them to /login, or to the app's home.
 */
export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status)
  const location = useLocation()
  // `fromState` goes back with them: an invite link joins the band with it.
  const { from, fromState } = (location.state ?? {}) as { from?: string; fromState?: unknown }

  if (status === 'unknown') return <SplashScreen />
  if (status === 'authenticated') return <Navigate to={from ?? '/'} state={fromState} replace />
  return children
}

/** Only for catalog admins (inside RequireAuth); others go home. The API checks too. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const isAdmin = useAuthStore((s) => s.user?.isAdmin)
  if (!isAdmin) return <Navigate to="/" replace />
  return children
}
