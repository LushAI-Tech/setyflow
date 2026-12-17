import type { SetlistItem } from '../../api/setlists'

/** Song numbers (1, 2, 3…) by item id; only songs are numbered. */
export function songNumbers(items: Pick<SetlistItem, 'id' | 'type'>[]): Map<string, number> {
  const numbers = new Map<string, number>()
  let n = 0
  for (const item of items) if (item.type === 'song') numbers.set(item.id, ++n)
  return numbers
}

/**
 * Length of the section each divider/encore opens (songs and breaks until the
 * next divider or encore), with how many of them have no length.
 */
export function sectionLengths(items: Pick<SetlistItem, 'id' | 'type' | 'effective'>[]): Map<string, { durationSec: number; unknown: number; songs: number }> {
  const lengths = new Map<string, { durationSec: number; unknown: number; songs: number }>()
  let current: { durationSec: number; unknown: number; songs: number } | null = null
  for (const item of items) {
    if (item.type === 'set_divider' || item.type === 'encore') {
      current = { durationSec: 0, unknown: 0, songs: 0 }
      lengths.set(item.id, current)
    } else if (current && (item.type === 'song' || item.type === 'break')) {
      if (item.type === 'song') current.songs++
      if (item.effective.durationSec == null) current.unknown++
      else current.durationSec += item.effective.durationSec
    }
  }
  return lengths
}

/** The title to show for any item type. */
export function itemTitle(item: Pick<SetlistItem, 'type' | 'title' | 'effective'>): string {
  switch (item.type) {
    case 'song':
      return item.effective.title ?? 'Untitled song'
    case 'break':
      return item.title ?? 'Break'
    case 'set_divider':
      return item.title ?? 'Set'
    case 'encore':
      return item.title ?? 'Encore'
    case 'note':
      return item.title ?? 'Note'
  }
}

/** Overridden for this show (differs from the library song's default). */
export function isOverridden(item: SetlistItem, field: 'key' | 'bpm' | 'durationSec' | 'capo' | 'tuning'): boolean {
  return item.song !== null && item[field] !== null && item[field] !== item.song[field]
}
