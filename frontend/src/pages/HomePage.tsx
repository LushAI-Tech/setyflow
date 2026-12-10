import { useState } from 'react'
import { Button, GradientBackground, Logo } from '@setlist/design-system'
import { useAuthStore } from '../stores/auth-store'

/** Placeholder signed-in home until the setlist screens exist. */
export function HomePage() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    await logout()
  }

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-ink text-white">
      <GradientBackground />

      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 lg:px-12">
        <Logo />
        <div className="flex items-center gap-4">
          <span className="hidden text-sm text-white/80 sm:inline">{user?.email}</span>
          <Button variant="outline" onClick={handleLogout} disabled={loggingOut}>
            {loggingOut ? 'Logging out…' : 'Log out'}
          </Button>
        </div>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-6 pb-24 lg:px-12">
        <p className="mb-4 text-sm font-medium tracking-[0.35em] text-white/80 uppercase">
          You’re in
        </p>
        <h1 className="text-5xl leading-[1.05] font-medium tracking-tight sm:text-6xl">
          Welcome, {user?.displayName}
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/80">
          Your setlists will live here. Start by creating your first show.
        </p>
      </section>
    </main>
  )
}
