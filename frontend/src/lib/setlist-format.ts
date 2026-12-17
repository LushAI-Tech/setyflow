import type { BadgeTone } from '@setlist/design-system'
import type { ItemType, SetlistStatus } from '../api/setlists'

/** Today as `YYYY-MM-DD` in the user's time zone (event dates have no zone). */
export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** `2027-01-15` → parts for a date chip, read as a calendar day (no UTC shift). */
export function formatEventDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return {
    month: date.toLocaleDateString(undefined, { month: 'short' }),
    day: d,
    long: date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  }
}

/**
 * A setlist's name for use in a link: `Zoṭawng Night!` → `zotawng-night`. Plain
 * letters and digits only, so it survives being pasted anywhere; empty when the
 * name has none (an emoji, or another script).
 */
export function setlistSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '')
}

/**
 * The page a public link opens. The name is only there for people to tell links
 * apart: the token alone finds the setlist, so links keep working after a rename.
 */
export function publicSetlistPath(token: string, name: string): string {
  const slug = setlistSlug(name)
  return slug ? `/s/${slug}/${token}` : `/s/${token}`
}

/** The page a band's invite link opens. As above, the name is only for people. */
export function bandInvitePath(token: string, name: string): string {
  const slug = setlistSlug(name)
  return slug ? `/join/${slug}/${token}` : `/join/${token}`
}

export const statusTone: Record<SetlistStatus, BadgeTone> = {
  draft: 'neutral',
  ready: 'green',
  performed: 'violet',
}

export const ITEM_LABEL: Record<ItemType, string> = {
  song: 'Song',
  break: 'Break',
  set_divider: 'Set divider',
  encore: 'Encore',
  note: 'Note',
}

/**
 * Whether a setlist's date has passed (the day itself doesn't count). The
 * server then reports it as performed, whatever it was marked.
 */
export const datePassed = (eventDate: string | null | undefined, today = todayIso()) => !!eventDate && eventDate < today
