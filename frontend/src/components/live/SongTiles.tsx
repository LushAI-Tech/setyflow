import { useEffect, useRef } from 'react'
import type { ItemType, LiveStatus } from '../../api/setlists'
import { CheckIcon, StarIcon } from '../icons'

/** One item in the live view's running order, as the tiles show it. */
export interface LiveTile {
  id: string
  type: ItemType
  title: string
  /** Writers, or the artist; songs only. */
  credit: string | null
  liveStatus: LiveStatus
}

/** Set dividers and the encore head the tiles after them. */
const isMarker = (item: LiveTile) => item.type === 'set_divider' || item.type === 'encore'

/**
 * The running order as a row of tiles, scrolling sideways from the left: a
 * song's title and writers (or the label of a break or note), grouped under
 * their set or the encore. Tap a tile to show it; the current one is
 * highlighted and kept in view. Set and encore names are headings only.
 */
export function SongTiles({
  items,
  currentId,
  onSelect,
}: {
  items: LiveTile[]
  currentId: string | undefined
  onSelect: (itemId: string) => void
}) {
  const tiles = useRef(new Map<string, HTMLButtonElement>())
  // Follow the current item, but only when it changes (not on every 15 s refetch).
  useEffect(() => {
    if (currentId) tiles.current.get(currentId)?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  }, [currentId])

  if (!items.length) return null

  // Each set divider or encore starts a group holding the items after it, up to the next one.
  const groups: { marker: LiveTile | null; members: LiveTile[] }[] = []
  for (const it of items) {
    if (isMarker(it)) groups.push({ marker: it, members: [] })
    else {
      if (!groups.length) groups.push({ marker: null, members: [] })
      groups[groups.length - 1].members.push(it)
    }
  }
  const numbers = new Map<string, number>()
  let n = 0
  for (const it of items) if (it.type === 'song') numbers.set(it.id, ++n)
  const register = (id: string) => (el: HTMLButtonElement | null) => {
    if (el) tiles.current.set(id, el)
    else tiles.current.delete(id)
  }

  const tile = (it: LiveTile) => {
    const active = it.id === currentId
    const song = it.type === 'song'
    const credit = it.credit
    return (
      <button
        key={it.id}
        ref={register(it.id)}
        type="button"
        aria-current={active ? 'step' : undefined}
        aria-label={`Go to ${it.title}`}
        onClick={() => onSelect(it.id)}
        className={[
          'shrink-0 snap-start rounded-2xl border px-3 py-2 text-left transition',
          song ? 'w-40 sm:w-48' : 'max-w-40',
          'landscape:w-full landscape:max-w-none',
          active
            ? 'border-white bg-white text-ink shadow-lg shadow-violet/20'
            : song
              ? 'border-white/10 bg-white/[0.06] hover:bg-white/10'
              : 'border-white/5 bg-transparent text-white/50 hover:bg-white/5',
          !active && it.liveStatus === 'skipped' ? 'opacity-50' : '',
        ].join(' ')}
      >
        <div className="flex items-center gap-1.5 text-xs tabular-nums">
          {song ? (
            <span className={active ? 'text-ink/60' : 'text-white/45'}>#{numbers.get(it.id)}</span>
          ) : (
            <span className={['tracking-wider uppercase', active ? 'text-ink/60' : 'text-white/40'].join(' ')}>
              {it.type}
            </span>
          )}
          {it.liveStatus === 'played' && <CheckIcon size={12} className="shrink-0 text-violet" />}
          {it.liveStatus === 'skipped' && <span className={active ? 'text-ink/50' : 'text-white/40'}>skipped</span>}
          {/* Portrait (phones): beside the number, so the row of tiles takes less height. */}
          {song && credit && <span className={['min-w-0 truncate landscape:hidden', active ? 'text-ink/60' : 'text-white/50'].join(' ')}>{credit}</span>}
        </div>
        <div className={['truncate font-medium', it.liveStatus === 'skipped' ? 'line-through' : ''].join(' ')}>{it.title}</div>
        {song && (
          <div className={['truncate text-xs portrait:hidden', active ? 'text-ink/60' : 'text-white/50'].join(' ')}>{credit || ' '}</div>
        )}
      </button>
    )
  }

  // Without sets or an encore there's nothing to group: just the tiles.
  if (!groups.some((g) => g.marker)) {
    return (
      <nav aria-label="Running order" className={`${RAIL} gap-2`}>
        {items.map(tile)}
      </nav>
    )
  }

  return (
    <nav aria-label="Running order" className={`${RAIL} items-stretch gap-3`}>
      {groups.map((g) => {
        const encore = g.marker?.type === 'encore'
        return (
          <section
            key={g.marker?.id ?? 'before-first-set'}
            aria-label={g.marker ? g.marker.title : 'Before the first set'}
            className={[
              'flex shrink-0 snap-start flex-col gap-1.5 rounded-2xl border p-1.5 landscape:w-full',
              encore ? 'border-gold/25 bg-gold/[0.04]' : 'border-white/10 bg-white/[0.02]',
            ].join(' ')}
          >
            {g.marker ? (
              <h2 className={['flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold tracking-wider uppercase', encore ? 'text-gold' : 'text-white/55'].join(' ')}>
                {encore && <StarIcon size={12} />}
                {g.marker.title}
                <span className="font-normal tracking-normal text-white/35 normal-case">
                  {plural(g.members.filter((m) => m.type === 'song').length, 'song')}
                </span>
              </h2>
            ) : (
              // Songs before the first set: no name, just the same height so the tiles line up.
              <span aria-hidden className="h-5" />
            )}
            {g.members.length > 0 ? (
              <div className="flex gap-2 landscape:flex-col">{g.members.map(tile)}</div>
            ) : (
              <p className="px-2.5 pb-1 text-xs text-white/40">No songs yet</p>
            )}
          </section>
        )
      })}
    </nav>
  )
}

/**
 * The running order's scroller: a row scrolling sideways in portrait, a column
 * on the left scrolling down in landscape.
 */
const RAIL = [
  'flex snap-x overflow-x-auto scroll-px-4 px-4 pt-3 pb-1 sm:scroll-px-6 sm:px-6 [scrollbar-width:thin]',
  'landscape:w-56 landscape:shrink-0 landscape:snap-y landscape:flex-col landscape:overflow-x-hidden landscape:overflow-y-auto',
  'landscape:scroll-py-3 landscape:border-r landscape:border-white/10 landscape:px-3 landscape:py-3 lg:landscape:w-72',
].join(' ')

/** "1 song", "3 songs". */
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
