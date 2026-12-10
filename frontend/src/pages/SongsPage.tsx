import { useDeferredValue, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, fieldClasses } from '@setlist/design-system'
import { type ArchivedFilter, songsQueryOptions } from '../api/songs'
import { PageHeader } from '../components/AppShell'
import { MusicIcon, PlusIcon, SearchIcon } from '../components/icons'
import { LibraryPicker } from '../components/LibraryPicker'
import { EmptyState, PageError } from '../components/QueryStates'
import { SongFormDialog } from '../components/SongFormDialog'
import { CatalogDialog } from '../components/CatalogDialog'
import { formatDuration } from '../lib/music'
import { writerNames } from '../api/writers'
import { XIcon } from '../components/icons'

const FILTERS: { value: ArchivedFilter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
]

/** A song library (personal or a band's): search, filter, add. `?band=<id>` picks the band. */
export function SongsPage() {
  const [params, setParams] = useSearchParams()
  const bandId = params.get('band')
  const archived = (params.get('show') as ArchivedFilter | null) ?? 'active'
  const writerId = params.get('writer')
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const [creating, setCreating] = useState(false)
  const [browsing, setBrowsing] = useState(false)
  const navigate = useNavigate()

  const songs = useQuery(songsQueryOptions({ bandId, q, archived, writerId }))
  const writerName = writerId
    ? songs.data?.flatMap((song) => song.writers).find((w) => w.id === writerId)?.name
    : undefined

  const setParam = (name: string, value: string | null) =>
    setParams(
      (p) => {
        if (value) p.set(name, value)
        else p.delete(name)
        return p
      },
      { replace: true },
    )

  return (
    <>
      <PageHeader
        title="Songs"
        description="Your repertoire: each song’s key, tempo, length and chart, ready to drop into any setlist."
        actions={
          <>
            <Button variant="outline" icon={<SearchIcon />} onClick={() => setBrowsing(true)}>
              Add from catalog
            </Button>
            <Button icon={<PlusIcon />} onClick={() => setCreating(true)}>
              New song
            </Button>
          </>
        }
      />

      {writerId && (
        <div className="mb-4 flex items-center gap-2 text-sm">
          <span className="text-white/60">Written by</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-violet/20 py-1 pr-1 pl-3 font-medium text-[#d9cfff]">
            {writerName ?? 'this writer'}
            <button type="button" aria-label="Show all writers' songs" onClick={() => setParam('writer', null)} className="grid size-6 place-items-center rounded-full hover:bg-white/15">
              <XIcon size={14} />
            </button>
          </span>
        </div>
      )}

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <LibraryPicker className="sm:w-56" value={bandId} onChange={(id) => setParam('band', id)} />
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
          <input
            type="search"
            aria-label="Search songs"
            placeholder="Search title, artist or writer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={fieldClasses({ extra: 'h-12 pl-11' })}
          />
        </div>
        <div className="flex rounded-full border border-white/15 bg-white/5 p-1" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={archived === f.value}
              onClick={() => setParam('show', f.value === 'active' ? null : f.value)}
              className={[
                'rounded-full px-4 py-2 text-sm font-medium transition',
                archived === f.value ? 'bg-white text-ink' : 'text-white/70 hover:text-white',
              ].join(' ')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {songs.isError ? (
        <PageError error={songs.error} retry={() => songs.refetch()} notFoundLabel="band" />
      ) : songs.isPending ? (
        <SongListSkeleton />
      ) : songs.data.length === 0 ? (
        q || archived !== 'active' || writerId ? (
          <EmptyState title="No matching songs" description="Try another search or filter." />
        ) : (
          <EmptyState
            icon={<MusicIcon size={24} />}
            title="No songs yet"
            description="Add the songs you play once, with their key, tempo and chart. Then build setlists from them in seconds."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button icon={<PlusIcon />} onClick={() => setCreating(true)}>Add your first song</Button>
                <Button variant="outline" icon={<SearchIcon />} onClick={() => setBrowsing(true)}>Browse the catalog</Button>
              </div>
            }
          />
        )
      ) : (
        <ul className={['divide-y divide-white/10 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] transition', songs.isPlaceholderData ? 'opacity-60' : ''].join(' ')}>
          {songs.data.map((song) => (
            <li key={song.id}>
              <Link to={`/songs/${song.id}`} className="flex items-center gap-4 px-5 py-4 transition hover:bg-white/5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{song.title}</span>
                    {song.archivedAt && <Badge>Archived</Badge>}
                    {song.chart && <Badge tone="violet">Chart</Badge>}
                  </div>
                  <div className="mt-0.5 truncate text-sm text-white/60">
                    {[song.artist, writerNames(song.writers), ...song.tags].filter(Boolean).join(' · ') || ' '}
                  </div>
                </div>
                <dl className="hidden shrink-0 grid-cols-3 gap-6 text-right text-sm tabular-nums sm:grid">
                  <Meta label="Key" value={song.key} />
                  <Meta label="BPM" value={song.bpm} />
                  <Meta label="Length" value={song.durationSec != null ? formatDuration(song.durationSec) : null} />
                </dl>
                <span className="text-sm text-white/70 tabular-nums sm:hidden">{song.key ?? ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {browsing && <CatalogDialog bandId={bandId} onClose={() => setBrowsing(false)} />}
      {creating && (
        <SongFormDialog bandId={bandId} onClose={() => setCreating(false)} onSaved={(song) => navigate(`/songs/${song.id}`)} />
      )}
    </>
  )
}

function Meta({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div className="w-14">
      <dt className="text-[11px] tracking-wider text-white/45 uppercase">{label}</dt>
      <dd className={value == null ? 'text-white/30' : ''}>{value ?? '–'}</dd>
    </div>
  )
}

function SongListSkeleton() {
  return (
    <div className="space-y-px overflow-hidden rounded-3xl border border-white/10" role="status" aria-label="Loading songs">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="h-[72px] animate-pulse bg-white/[0.04]" />
      ))}
    </div>
  )
}
