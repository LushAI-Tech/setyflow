import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router'
import { IconButton, Logo } from '@setlist/design-system'
import { useLogoutMutation } from '../api/auth'
import { useAuthStore } from '../stores/auth-store'
import { ListIcon, LogoutIcon, MusicIcon, StarIcon, UsersIcon } from './icons'

const NAV = [
  { to: '/', label: 'Setlists', icon: <ListIcon />, end: true },
  { to: '/songs', label: 'Songs', icon: <MusicIcon /> },
  { to: '/bands', label: 'Bands', icon: <UsersIcon /> },
]
const ADMIN_NAV = { to: '/admin/catalog', label: 'Catalog', icon: <StarIcon />, end: false }

/** Header + navigation around every signed-in screen (live mode excepted). */
export function AppShell() {
  const user = useAuthStore((s) => s.user)
  const logout = useLogoutMutation()
  const nav = user?.isAdmin ? [...NAV, ADMIN_NAV] : NAV

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-ink text-white">
      {/* A calm version of the landing glow: enough brand, no distraction. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 h-[480px] bg-[radial-gradient(ellipse_at_top,rgba(139,108,255,0.28),transparent_65%)]"
      />
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <NavLink to="/" aria-label="Setlist home">
            <Logo />
          </NavLink>
          <nav className="hidden items-center gap-1 sm:flex" aria-label="Main">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    'rounded-full px-4 py-2 text-sm font-medium transition',
                    isActive ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-sm text-white/70 md:inline">{user?.displayName}</span>
            <IconButton label="Log out" onClick={() => logout.mutate()} disabled={logout.isPending}>
              <LogoutIcon />
            </IconButton>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 sm:pb-16">
        <Outlet />
      </main>

      {/* Phones: bottom tab bar. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-white/10 bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden"
      >
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              [
                'flex flex-col items-center gap-1 py-3 text-xs font-medium',
                isActive ? 'text-white' : 'text-white/55',
              ].join(' ')
            }
          >
            {item.icon}
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

/** Title row of a page: heading, optional line under it, actions on the right. */
export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
}: {
  title: ReactNode
  eyebrow?: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-xs font-medium tracking-[0.25em] text-white/60 uppercase">{eyebrow}</div>}
        <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">{title}</h1>
        {description && <div className="mt-2 text-white/70">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
