import { useDeferredValue, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Dialog, fieldClasses } from '@setlist/design-system'
import { bandsQueryOptions } from '../api/bands'
import { type CatalogSong, catalogSearchQueryOptions, useAddFromCatalog } from '../api/catalog'
import { songsQueryOptions } from '../api/songs'
import { writerNames } from '../api/writers'
import { errorMessage } from '../lib/errors'
import { formatDuration } from '../lib/music'
import { CheckIcon, PlusIcon, SearchIcon } from './icons'

/**
 * Search the shared catalog and add songs to the library being shown
 * (`bandId` null = personal). Each add is a private copy.
 */
export function CatalogDialog({ bandId, onClose }: { bandId: string | null; onClose: () => void }) {
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const results = useQuery(catalogSearchQueryOptions(q))
  const library = useQuery(songsQueryOptions({ bandId, archived: 'all' }))
  const bands = useQuery(bandsQueryOptions)
  const add = useAddFromCatalog()
  // Songs added in this dialog, catalog id → new song id.
  const [added, setAdded] = useState<Record<string, string>>({})

  const libraryName = bandId ? (bands.data?.find((b) => b.id === bandId)?.name ?? 'the band') : 'your songs'
  const inLibrary = new Map(
    (library.data ?? []).filter((s) => s.catalogSongId).map((s) => [s.catalogSongId as string, s.id]),
  )

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Add from the catalog"
      description={`Well-known songs with their writers and original details. Adding one puts your own copy in ${libraryName}, to change as you like.`}
      footer={
        <Button variant="outline" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="relative mb-4">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
        <input
          type="search"
          aria-label="Search the catalog"
          placeholder="Search title, artist or writer"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={fieldClasses({ extra: 'h-12 pl-11' })}
          autoFocus
        />
      </div>

      {add.error && <Alert className="mb-4">{errorMessage(add.error)}</Alert>}

      {results.isError ? (
        <Alert>{errorMessage(results.error)}</Alert>
      ) : results.isPending ? (
        <p className="py-6 text-center text-white/60" role="status">
          Loading…
        </p>
      ) : results.data.length === 0 ? (
        <p className="py-6 text-center text-white/60">
          {q ? `Nothing in the catalog matches “${q}”.` : 'The catalog is empty for now.'}
        </p>
      ) : (
        <ul
          aria-label="Catalog songs"
          className={['divide-y divide-white/10 rounded-2xl border border-white/10', results.isPlaceholderData ? 'opacity-60' : ''].join(' ')}
        >
          {results.data.map((song) => {
            const ownId = added[song.id] ?? inLibrary.get(song.id)
            return (
              <li key={song.id} className="flex items-center gap-4 px-4 py-3">
                <CatalogSongSummary song={song} />
                {ownId ? (
                  <Link to={`/songs/${ownId}`} className="inline-flex shrink-0 items-center gap-1.5 text-sm text-violet hover:underline">
                    <CheckIcon size={16} /> In your library
                  </Link>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<PlusIcon />}
                    disabled={add.isPending && add.variables?.id === song.id}
                    aria-label={`Add ${song.title}`}
                    onClick={() =>
                      add.mutate({ id: song.id, bandId }, { onSuccess: (created) => setAdded((a) => ({ ...a, [song.id]: created.id })) })
                    }
                  >
                    Add
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}

/** Title, then artist · year · writers, then key / BPM / length when known. */
export function CatalogSongSummary({ song }: { song: CatalogSong }) {
  const details = [
    song.key && `Key ${song.key}`,
    song.bpm && `${song.bpm} BPM`,
    song.durationSec != null && formatDuration(song.durationSec),
  ].filter(Boolean)
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2">
        <span className="truncate font-medium">{song.title}</span>
        {song.publicDomain && <Badge tone="violet">Public domain</Badge>}
      </div>
      <div className="mt-0.5 truncate text-sm text-white/60">
        {[song.originalArtist, song.year, writerNames(song.writers)].filter(Boolean).join(' · ') || ' '}
      </div>
      {details.length > 0 && <div className="mt-0.5 text-xs text-white/45 tabular-nums">{details.join(' · ')}</div>}
    </div>
  )
}
