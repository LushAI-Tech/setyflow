import { useState } from 'react'
import type { DragEvent, ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bandsQueryOptions } from '../api/bands'
import { ALL_LIBRARIES, type Song } from '../api/songs'
import { CopyIcon, ListIcon, MusicIcon, UsersIcon } from './icons'

/** A library tile's value: every library, the personal one (`null`), or a band id. */
export type LibraryChoice = typeof ALL_LIBRARIES | string | null

/**
 * The song libraries as a row of tiles, scrolling sideways: "All songs",
 * "Personal", then each band. Click one to show its songs. While a song is
 * being dragged, the libraries it can be copied into light up as drop targets
 * ("All songs" and the song's own library can't take it).
 */
export function LibraryTiles({
  value,
  onChange,
  dragging,
  onDropSong,
}: {
  value: LibraryChoice
  onChange: (library: LibraryChoice) => void
  /** The song being dragged, if any. */
  dragging: Song | null
  /** A song was dropped on a library: copy it there (`null` = personal). */
  onDropSong: (song: Song, bandId: string | null) => void
}) {
  const bands = useQuery(bandsQueryOptions)
  const tiles: { value: LibraryChoice; label: string; icon: ReactNode }[] = [
    { value: ALL_LIBRARIES, label: 'All songs', icon: <ListIcon size={18} /> },
    { value: null, label: 'Personal', icon: <MusicIcon size={18} /> },
    ...(bands.data ?? []).map((b) => ({ value: b.id, label: b.name, icon: <UsersIcon size={18} /> })),
  ]

  /** Whether the dragged song can be copied into this library. */
  const accepts = (tile: LibraryChoice) => {
    if (!dragging || tile === ALL_LIBRARIES) return false
    return tile === null ? dragging.bandId !== null : dragging.bandId !== tile
  }

  return (
    <div role="group" aria-label="Library" className="-mx-1 mb-4 flex snap-x gap-2 overflow-x-auto px-1 pt-1 pb-2 [scrollbar-width:thin]">
      {tiles.map((tile) => (
        <Tile
          key={tile.value ?? 'personal'}
          label={tile.label}
          icon={tile.icon}
          selected={value === tile.value}
          dragging={!!dragging}
          accepts={accepts(tile.value)}
          onSelect={() => onChange(tile.value)}
          onDrop={() => dragging && onDropSong(dragging, tile.value === null ? null : tile.value)}
        />
      ))}
    </div>
  )
}

function Tile({
  label,
  icon,
  selected,
  dragging,
  accepts,
  onSelect,
  onDrop,
}: {
  label: string
  icon: ReactNode
  selected: boolean
  dragging: boolean
  accepts: boolean
  onSelect: () => void
  onDrop: () => void
}) {
  const [over, setOver] = useState(false)
  const allowDrop = (e: DragEvent) => {
    if (!accepts) return
    e.preventDefault() // marks this tile as a valid drop target
    e.dataTransfer.dropEffect = 'copy'
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      onDragEnter={(e) => {
        allowDrop(e)
        if (accepts) setOver(true)
      }}
      onDragOver={allowDrop}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (accepts) onDrop()
      }}
      className={[
        'flex h-16 min-w-36 shrink-0 snap-start items-center gap-3 rounded-2xl border px-4 text-left transition',
        selected ? 'border-white bg-white text-ink' : 'border-white/15 bg-white/[0.05] text-white/85 hover:border-white/35 hover:bg-white/10',
        // While dragging: drop targets glow, the rest step back.
        dragging && accepts ? 'border-dashed border-violet ring-2 ring-violet/40' : '',
        dragging && accepts && over ? 'scale-[1.03] bg-violet/30 text-white' : '',
        dragging && !accepts ? 'opacity-40' : '',
        // Children ignore the pointer mid-drag, so moving over them doesn't fire dragleave.
        dragging ? '[&_*]:pointer-events-none' : '',
      ].join(' ')}
    >
      <span className={['grid size-9 shrink-0 place-items-center rounded-full', selected && !over ? 'bg-ink/10' : 'bg-white/10'].join(' ')}>
        {dragging && accepts ? <CopyIcon size={18} /> : icon}
      </span>
      <span className="min-w-0">
        <span className="block max-w-40 truncate font-medium">{label}</span>
        {dragging && accepts && <span className={['block text-xs', over ? 'text-white/80' : 'text-violet'].join(' ')}>Drop to copy</span>}
      </span>
    </button>
  )
}
