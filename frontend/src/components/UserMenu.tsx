import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useLogoutMutation } from '../api/auth'
import { initials } from '../lib/initials'
import { useAuthStore } from '../stores/auth-store'
import { ChevronDownIcon, LogoutIcon, UserIcon } from './icons'

/** The user's photo, or their initials on the brand gradient until they have one. */
export function Avatar({ name, url, size = 32 }: { name?: string; url?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.4 }
  return url ? (
    <img src={url} alt="" style={style} className="shrink-0 rounded-full object-cover" />
  ) : (
    <span aria-hidden style={style} className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet to-gold font-semibold text-ink">
      {initials(name ?? '')}
    </span>
  )
}

/** The signed-in user's name and avatar in the header, opening their menu. */
export function UserMenu() {
  const user = useAuthStore((s) => s.user)
  const logout = useLogoutMutation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuId = useId()

  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? [])
  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) button.current?.focus()
  }

  // A click outside closes it; the first item takes focus when it opens.
  useEffect(() => {
    if (!open) return
    items()[0]?.focus()
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function onMenuKey(e: KeyboardEvent) {
    const list = items()
    const at = list.indexOf(document.activeElement as HTMLElement)
    const move = (to: number) => {
      e.preventDefault()
      list[(to + list.length) % list.length]?.focus()
    }
    if (e.key === 'ArrowDown') move(at + 1)
    else if (e.key === 'ArrowUp') move(at - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(list.length - 1)
    else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'Tab') setOpen(false)
  }

  if (!user) return null
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${user.displayName}: account menu`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        className={['flex items-center gap-2 rounded-full py-1 pr-2 pl-1 transition md:pl-3', open ? 'bg-white/15' : 'hover:bg-white/10'].join(' ')}
      >
        <span className="hidden max-w-40 truncate text-sm text-white/80 md:inline">{user.displayName}</span>
        <Avatar name={user.displayName} url={user.avatarUrl} />
        <ChevronDownIcon size={14} className={['text-white/50 transition', open ? 'rotate-180' : ''].join(' ')} />
      </button>

      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-white/15 bg-[#1d1236] p-1.5 shadow-xl shadow-black/40"
        >
          <div className="flex items-center gap-3 px-3 py-3">
            <Avatar name={user.displayName} url={user.avatarUrl} size={40} />
            <div className="min-w-0">
              <div className="truncate font-medium">{user.displayName}</div>
              <div className="truncate text-sm text-white/55">{user.email}</div>
            </div>
          </div>
          <div className="my-1 h-px bg-white/10" role="separator" />
          <MenuLink to="/profile" icon={<UserIcon size={16} />} onPick={() => close(false)}>
            Update profile
          </MenuLink>
          <div className="my-1 h-px bg-white/10" role="separator" />
          <button type="button" role="menuitem" className={itemClass} disabled={logout.isPending} onClick={() => logout.mutate()}>
            <LogoutIcon size={16} />
            {logout.isPending ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      )}
    </div>
  )
}

const itemClass =
  'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/85 outline-none transition hover:bg-white/10 focus-visible:bg-white/10 disabled:opacity-50'

function MenuLink({ to, icon, onPick, children }: { to: string; icon: ReactNode; onPick: () => void; children: ReactNode }) {
  return (
    <Link to={to} role="menuitem" className={itemClass} onClick={onPick}>
      {icon}
      {children}
    </Link>
  )
}
