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
