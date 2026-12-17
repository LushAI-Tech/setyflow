import { Fragment, useState } from 'react'
import { useDebouncedValue } from '../lib/use-debounced-value'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Dialog, fieldClasses } from '@setlist/design-system'
import { bandsQueryOptions } from '../api/bands'
import { type CatalogSong, catalogSearchQueryOptions, useAddFromCatalog } from '../api/catalog'
import { ALL_LIBRARIES, type Song, songsQueryOptions, songThemeLabel } from '../api/songs'
import { writerNames, writerPath } from '../api/writers'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatDuration } from '../lib/music'
import { CheckIcon, PlusIcon, SearchIcon } from './icons'
import { useThemeFilter } from '../lib/use-theme-filter'
import { ThemeFilter } from './ThemeFilter'
import { VerifiedMark } from './VerifiedMark'
import { WriterAvatar } from './WriterAvatar'

/** Title and artist, ignoring case and spacing: how "the same song" is told apart. */
const songKey = (title: string, artist: string | null) =>
  `${title.trim().replace(/\s+/g, ' ').toLowerCase()}\u0000${(artist ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`

/**
 * Search the shared catalog and add songs to a library (`bandId` null =
 * personal). Each add is a private copy. Songs already in the libraries being
 * looked at (`checkLibrary`: every one from "All songs") can't be added again:
 * they link to the song that's there instead. Adding to a band with a theme
 * starts filtered to that theme; any theme can be picked.
 */
export function CatalogDialog({
  bandId,
  checkLibrary = bandId,
  onClose,
}: {
  bandId: string | null
  /** Which songs count as "already added": a library, or `ALL_LIBRARIES`. Defaults to the target. */
  checkLibrary?: string | null
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search.trim())
  const bands = useQuery(bandsQueryOptions)
  const themeFilter = useThemeFilter(bandId)
  const { theme } = themeFilter
  const results = useQuery(catalogSearchQueryOptions(q, theme))
  const library = useQuery(songsQueryOptions({ bandId: checkLibrary, archived: 'all' }))
  const add = useAddFromCatalog()
  // Songs added in this dialog, catalog id → new song id.
  const [added, setAdded] = useState<Record<string, string>>({})

  const bandName = (id: string) => bands.data?.find((b) => b.id === id)?.name ?? 'a band'
  const libraryName = bandId ? bandName(bandId) : 'your songs'
  // The library's songs, by catalog link and by title + artist (a copy, or typed in).
  const byCatalogId = new Map<string, Song>()
  const byTitle = new Map<string, Song>()
  for (const s of library.data ?? []) {
    if (s.catalogSongId && !byCatalogId.has(s.catalogSongId)) byCatalogId.set(s.catalogSongId, s)
    const key = songKey(s.title, s.artist)
    if (!byTitle.has(key)) byTitle.set(key, s)
  }
  const existing = (song: CatalogSong) => byCatalogId.get(song.id) ?? byTitle.get(songKey(song.title, song.originalArtist))
  /** Where an existing song lives, when more than one library is being checked. */
  const whereIs = (s: Song) =>
    checkLibrary !== ALL_LIBRARIES ? 'In your library' : s.bandId ? `In ${bandName(s.bandId)}` : 'In Personal'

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

      <ThemeFilter value={themeFilter.value} onChange={themeFilter.setValue} />
      {themeFilter.fromBand && (
        <p className="-mt-2 mb-4 text-sm text-white/55">
          Showing {songThemeLabel(themeFilter.fromBand)} songs, the theme of {libraryName}.
        </p>
      )}

      {add.error && (
        <Alert className="mb-4">
          {add.error instanceof ApiError && add.error.status === 409 ? 'That song is already in this library.' : errorMessage(add.error)}
        </Alert>
      )}

      {results.isError ? (
        <Alert>{errorMessage(results.error)}</Alert>
      ) : results.isPending ? (
        <p className="py-6 text-center text-white/60" role="status">
          Loading…
        </p>
      ) : results.data.length === 0 ? (
        <p className="py-6 text-center text-white/60">
          {theme
            ? `No ${songThemeLabel(theme)} songs${q ? ` match “${q}”` : ' in the catalog yet'}.`
            : q
              ? `Nothing in the catalog matches “${q}”.`
              : 'The catalog is empty for now.'}
          {theme && (
            <button type="button" onClick={() => themeFilter.setValue('all')} className="ml-1 font-medium text-violet hover:underline">
              Show all themes
            </button>
          )}
        </p>
      ) : (
        <ul
          aria-label="Catalog songs"
          className={['divide-y divide-white/10 rounded-2xl border border-white/10', results.isPlaceholderData ? 'opacity-60' : ''].join(' ')}
        >
          {results.data.map((song) => {
            const have = existing(song)
            const ownId = added[song.id] ?? have?.id
            const label = added[song.id] ? 'Added' : have ? whereIs(have) : ''
            return (
              <li key={song.id} className="flex items-center gap-4 px-4 py-3">
                <WriterAvatar writers={song.writers} />
                <CatalogSongSummary song={song} />
                {ownId ? (
                  <Link
                    to={`/my-songs/${ownId}`}
                    className="inline-flex shrink-0 items-center gap-1.5 text-sm text-violet hover:underline"
                    aria-label={`${song.title}: ${label}, open it`}
                  >
                    <CheckIcon size={16} /> {label}
                  </Link>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<PlusIcon />}
                    // Wait for the library, so a song already there can't be added in the meantime.
                    disabled={library.isPending || (add.isPending && add.variables?.id === song.id)}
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

/**
 * Title, then artist · year · writers, then key / BPM / length when known. The
 * labels sit beside the title, or under it where this is narrow (by its own
 * width: it's also used in side panels and dialogs).
 *
 * With `adminLinks`, the whole summary opens the song, and each writer's name
 * opens that writer.
 */
export function CatalogSongSummary({ song, adminLinks = false }: { song: CatalogSong; adminLinks?: boolean }) {
  const details = [
    song.key && `Key ${song.key}`,
    song.bpm && `${song.bpm} BPM`,
    song.durationSec != null && formatDuration(song.durationSec),
  ].filter(Boolean)
  return (
    <div className="@container relative min-w-0 flex-1">
      <div className="flex flex-col gap-x-2 gap-y-1 @md:flex-row @md:items-center">
        <span className="line-clamp-2 min-w-0 font-medium wrap-anywhere @md:line-clamp-none @md:truncate">
          {adminLinks ? (
            // Stretched over the summary, so the writers' links can sit on top rather than inside it.
            <Link to={`/admin/catalog/${song.id}`} className="underline-offset-4 hover:underline after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-violet" aria-label={`Open ${song.title}`}>
              {song.title}
            </Link>
          ) : (
            song.title
          )}
        </span>
        <div className="flex flex-wrap items-center gap-1 empty:hidden @max-md:*:px-2 @max-md:*:py-px @max-md:*:text-[11px] @md:shrink-0 @md:gap-2">
          {song.theme && <Badge tone="gold">{songThemeLabel(song.theme)}</Badge>}
          {song.publicDomain && <Badge tone="violet">Public domain</Badge>}
        </div>
      </div>
      {adminLinks ? (
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-white/60">
          {song.writers.length > 0 && (
            <span className="max-w-full wrap-anywhere">
              by{' '}
              {song.writers.map((w, i) => (
                <Fragment key={w.id}>
                  {i > 0 && ', '}
                  <Link to={writerPath(w.id)} className="relative z-10 text-[#d9cfff] underline-offset-4 hover:underline" title={`About ${w.name}`}>
                    {w.name}
                  </Link>
                  {w.verified && <VerifiedMark size={14} className="ml-1" />}
                </Fragment>
              ))}
            </span>
          )}
          {(song.originalArtist || song.year) && (
            <span className="max-w-full truncate">
              {song.writers.length > 0 && '· '}
              {[song.originalArtist, song.year].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      ) : (
        <div className="mt-0.5 truncate text-sm text-white/60">
          {[writerNames(song.writers), song.originalArtist, song.year].filter(Boolean).join(' · ') || ' '}
        </div>
      )}
      {details.length > 0 && <div className="mt-0.5 text-xs text-white/45 tabular-nums">{details.join(' · ')}</div>}
    </div>
  )
}
