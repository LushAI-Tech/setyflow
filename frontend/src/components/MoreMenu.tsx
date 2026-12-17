import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { IconButton } from '@setlist/design-system'
import { MoreIcon } from './icons'

export interface MenuAction {
  label: string
  icon: ReactNode
  onSelect: () => void
  disabled?: boolean
  tone?: 'default' | 'danger'
}

/** A ⋯ button opening a short list of actions, for screens too narrow to show them all. */
export function MoreMenu({ label, actions, className = '', size }: { label: string; actions: MenuAction[]; className?: string; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuId = useId()

  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? [])
  const close = () => {
    setOpen(false)
    root.current?.querySelector('button')?.focus()
  }

  // A tap outside closes it; the first action takes focus when it opens.
  useEffect(() => {
    if (!open) return
    items()[0]?.focus({ preventScroll: true })
    // Near the bottom of the screen: bring all of it above the tab bar.
    menu.current?.scrollIntoView({ block: 'nearest' })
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

  return (
    <div ref={root} className={['relative shrink-0', className].join(' ')}>
      <IconButton size={size} label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen((o) => !o)}>
        <MoreIcon />
      </IconButton>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-20 mt-1 w-48 scroll-mb-24 rounded-2xl border border-white/15 bg-[#1d1236] p-1.5 shadow-xl shadow-black/40"
        >
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              disabled={a.disabled}
              onClick={() => {
                // Focus goes back to ⋯ first, so a dialog opened from here returns it there.
                close()
                a.onSelect()
              }}
              className={[
                'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm outline-none transition hover:bg-white/10 focus-visible:bg-white/10 disabled:opacity-50',
                a.tone === 'danger' ? 'text-[#ffb39a]' : 'text-white/85',
              ].join(' ')}
            >
              {a.icon}
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
