import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, fieldClasses, TextField } from '@setlist/design-system'
import { bandsQueryOptions } from '../../api/bands'
import { catalogSearchQueryOptions } from '../../api/catalog'
import { librarySearchQueryOptions, type Setlist, useAddItem } from '../../api/setlists'
import { songsQueryOptions, songThemeLabel } from '../../api/songs'
import { writerNames } from '../../api/writers'
import { formatDuration, parseDuration } from '../../lib/music'
import { useAuthStore } from '../../stores/auth-store'
import { CoffeeIcon, DividerIcon, MusicIcon, NoteIcon, PlusIcon, SearchIcon, StarIcon } from '../icons'
import { errorMessage, fieldError } from '../../lib/errors'
import { useDebouncedValue } from '../../lib/use-debounced-value'
import { CatalogSongSummary } from '../CatalogDialog'
import { SongFormDialog } from '../SongFormDialog'
import { useThemeFilter } from '../../lib/use-theme-filter'
import { ThemeFilter } from '../ThemeFilter'

type Mode = 'song' | 'oneoff' | 'break' | 'set_divider' | 'encore' | 'note'

const MODES: { mode: Mode; label: string; icon: ReactNode }[] = [
  { mode: 'song', label: 'Song', icon: <MusicIcon size={16} /> },
  { mode: 'oneoff', label: 'One-off', icon: <PlusIcon size={16} /> },
  { mode: 'break', label: 'Break', icon: <CoffeeIcon size={16} /> },
  { mode: 'set_divider', label: 'Set', icon: <DividerIcon size={16} /> },
  { mode: 'encore', label: 'Encore', icon: <StarIcon size={16} /> },
  { mode: 'note', label: 'Note', icon: <NoteIcon size={16} /> },
]

/** Appends items to the end of the setlist. */
export function AddItemPanel({ setlist }: { setlist: Setlist }) {
  const [mode, setMode] = useState<Mode>('song')
  const add = useAddItem(setlist.id)
  const hasEncore = setlist.items.some((i) => i.type === 'encore')
  const nextSet = setlist.items.filter((i) => i.type === 'set_divider').length + 1

  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 sm:p-5" aria-label="Add to setlist">
      <div className="mb-4 grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap" role="tablist" aria-label="What to add">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            role="tab"
            aria-selected={mode === m.mode}
            onClick={() => {
              setMode(m.mode)
              add.reset()
            }}
            className={[
              'inline-flex items-center justify-center gap-1.5 rounded-full px-2 py-2 whitespace-nowrap [&_svg]:shrink-0 sm:px-3.5 sm:py-1.5 text-sm font-medium transition',
              mode === m.mode ? 'bg-white text-ink' : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white',
            ].join(' ')}
          >
            {m.icon}
            {m.label}
          </button>
        ))}
      </div>

      {add.error && (
        <Alert className="mb-4">
          {fieldError(add.error, 'songId') ?? fieldError(add.error, 'catalogSongId') ?? errorMessage(add.error)}
        </Alert>
      )}

      {mode === 'song' && (
        <SongPicker
          setlist={setlist}
          onPick={(songId) => add.mutate({ type: 'song', songId })}
          onPickCatalog={(catalogSongId) => add.mutate({ type: 'song', catalogSongId })}
          pending={add.isPending}
          pendingCatalogId={add.isPending ? add.variables?.catalogSongId : undefined}
        />
      )}
      {mode === 'oneoff' && (
        <TitleForm
          key="oneoff"
          label="Song title"
          placeholder="A song that’s not in the library"
          hint="For a one-time cover or a jam. Add it to Songs to reuse it."
          withLength
          submitLabel="Add song"
          pending={add.isPending}
          error={add.error}
          onSubmit={(title, durationSec) => add.mutateAsync({ type: 'song', title, ...(durationSec != null ? { durationSec } : {}) })}
        />
      )}
      {mode === 'break' && (
        <TitleForm
          key="break"
          label="Label"
          initial="Break"
          withLength
          lengthLabel="Length"
          submitLabel="Add break"
          pending={add.isPending}
          error={add.error}
          onSubmit={(title, durationSec) => add.mutateAsync({ type: 'break', title, ...(durationSec != null ? { durationSec } : {}) })}
        />
      )}
      {mode === 'set_divider' && (
        <TitleForm
          key={`set-${nextSet}`}
          label="Set name"
          initial={`Set ${nextSet}`}
          hint="Starts a new set; its length is totalled separately."
          submitLabel="Add set divider"
          pending={add.isPending}
          error={add.error}
          onSubmit={(title) => add.mutateAsync({ type: 'set_divider', title })}
        />
      )}
      {mode === 'encore' &&
        (hasEncore ? (
          <p className="text-sm text-white/60">This setlist already has an encore marker. Songs after it are the encore.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-white/65">Adds the encore marker. Everything after it is played if the crowd asks for more.</p>
            <Button icon={<StarIcon size={16} />} disabled={add.isPending} onClick={() => add.mutate({ type: 'encore' })}>
              Add encore
            </Button>
          </div>
        ))}
      {mode === 'note' && (
        <TitleForm
          key="note"
          label="Note"
          placeholder="Band intros · Thank the venue · Tune to Drop D"
          submitLabel="Add note"
          pending={add.isPending}
          error={add.error}
          onSubmit={(title) => add.mutateAsync({ type: 'note', title })}
        />
      )}
    </section>
  )
}

/**
 * Whether the user can add songs to the setlist's library (a member of its
 * band, or the personal owner). Guest editors use the library but can't grow it.
 */
function useOwnsLibrary(setlist: Setlist) {
  const me = useAuthStore((s) => s.user)
  const bands = useQuery(bandsQueryOptions)
  return setlist.bandId ? !!bands.data?.some((b) => b.id === setlist.bandId) : setlist.ownerUserId === me?.id
}

/**
 * One search over the setlist's library (band or personal) and, for people
 * who can add to that library, the public catalog. Library songs come first;
 * picking a public song copies it into the library (or reuses the copy) and
 * adds it to the setlist.
 */
function SongPicker({
  setlist,
  onPick,
  onPickCatalog,
  pending,
  pendingCatalogId,
}: {
  setlist: Setlist
  onPick: (songId: string) => void
  onPickCatalog: (catalogSongId: string) => void
  pending: boolean
  pendingCatalogId: string | undefined
}) {
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search.trim())
  const [creating, setCreating] = useState(false)
  const add = useAddItem(setlist.id)
  const ownsLibrary = useOwnsLibrary(setlist)

  const libraryResults = useQuery(librarySearchQueryOptions(setlist.id, q))
  // Adding a public song copies it into the library, which guests can't change.
  const themeFilter = useThemeFilter(setlist.bandId)
  const { theme } = themeFilter
  const catalogResults = useQuery({ ...catalogSearchQueryOptions(q, theme), enabled: ownsLibrary })
  const library = useQuery({ ...songsQueryOptions({ bandId: setlist.bandId, archived: 'active' }), enabled: ownsLibrary })

  const used = new Set(setlist.items.map((i) => i.songId).filter(Boolean))
  const shown = new Set(libraryResults.data?.map((s) => s.id))
  // Catalog id → the library's copy. A public song whose copy is listed above isn't repeated.
  const copies = new Map((library.data ?? []).filter((s) => s.catalogSongId).map((s) => [s.catalogSongId as string, s.id]))
  const publicSongs = (catalogResults.data ?? []).filter((s) => !shown.has(copies.get(s.id) ?? ''))

  const libraryName = setlist.band ? `${setlist.band.name}’s songs` : setlist.ownerUserId && !ownsLibrary ? 'Owner’s songs' : 'Your songs'
  const rowClass =
    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10 disabled:opacity-50'

  return (
    <div>
      <div className="relative mb-3">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
        <input
          type="search"
          aria-label="Search songs"
          placeholder={ownsLibrary ? 'Search titles, writers and public songs' : `Search ${libraryName.toLowerCase()}`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={fieldClasses({ extra: 'h-11 pl-11' })}
        />
      </div>

      <div
        className={[
          'max-h-96 space-y-4 overflow-y-auto',
          libraryResults.isPlaceholderData || catalogResults.isPlaceholderData ? 'opacity-60' : '',
        ].join(' ')}
      >
        <section aria-labelledby="picker-library">
          <GroupHeading id="picker-library">{libraryName}</GroupHeading>
          {libraryResults.isError ? (
            <Alert>{errorMessage(libraryResults.error)}</Alert>
          ) : libraryResults.data?.length === 0 ? (
            <p className="px-3 py-2 text-sm text-white/60">
              {q ? `No songs match “${q}”.` : 'The library is empty.'}{' '}
              {ownsLibrary && (
                <button type="button" className="text-violet hover:underline" onClick={() => setCreating(true)}>
                  Create {q ? `“${q}”` : 'a song'}
                </button>
              )}
            </p>
          ) : (
            <ul className="space-y-1">
              {libraryResults.data?.map((song) => (
                <li key={song.id}>
                  <button type="button" disabled={pending} onClick={() => onPick(song.id)} className={rowClass}>
                    <PlusIcon size={16} className="shrink-0 text-white/50" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{song.title}</span>
                      {/* Writers; the artist only for a song with none credited yet. */}
                      {(song.writers.length > 0 || song.artist) && (
                        <span className="block truncate text-sm text-white/55">{writerNames(song.writers) || song.artist}</span>
                      )}
                    </span>
                    {used.has(song.id) && <span className="text-xs text-white/45">in set</span>}
                    <span className="w-10 text-right text-sm text-white/70 tabular-nums">{song.key ?? ''}</span>
                    <span className="hidden w-12 text-right text-sm text-white/55 tabular-nums sm:block">
                      {song.durationSec != null ? formatDuration(song.durationSec) : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {ownsLibrary && !!libraryResults.data?.length && (
            <button type="button" className="mt-2 px-3 text-sm text-violet hover:underline" onClick={() => setCreating(true)}>
              + New song in the library
            </button>
          )}
        </section>

        {ownsLibrary && (
          <section aria-labelledby="picker-public">
            <GroupHeading id="picker-public" hint="Adding one puts your own copy in the library">
              Public songs
            </GroupHeading>
            <ThemeFilter value={themeFilter.value} onChange={themeFilter.setValue} size="sm" className="mt-3 mb-2 px-3" />
            {themeFilter.fromBand && (
              <p className="mb-2 px-3 text-xs text-white/50">
                Showing {songThemeLabel(themeFilter.fromBand)} songs, the theme of {setlist.band?.name ?? 'the band'}.
              </p>
            )}
            {catalogResults.isError ? (
              <Alert>{errorMessage(catalogResults.error)}</Alert>
            ) : catalogResults.isPending ? (
              <p className="px-3 py-2 text-sm text-white/60" role="status">
                Loading…
              </p>
            ) : publicSongs.length === 0 ? (
              <p className="px-3 py-2 text-sm text-white/60">
                {theme
                  ? `No ${songThemeLabel(theme)} public songs${q ? ` match “${q}”` : ' yet'}.`
                  : q
                    ? `No public songs match “${q}”.`
                    : 'No public songs yet.'}
                {theme && (
                  <button type="button" onClick={() => themeFilter.setValue('all')} className="ml-1 text-violet hover:underline">
                    Show all themes
                  </button>
                )}
              </p>
            ) : (
              <ul className="space-y-1">
                {publicSongs.map((song) => {
                  const copyId = copies.get(song.id)
                  return (
                    <li key={song.id}>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => onPickCatalog(song.id)}
                        aria-label={`Add ${song.title}`}
                        className={rowClass}
                      >
                        <PlusIcon size={16} className="shrink-0 text-white/50" />
                        <CatalogSongSummary song={song} />
                        <span className="shrink-0 text-xs text-white/45">
                          {pendingCatalogId === song.id ? 'Adding…' : copyId && used.has(copyId) ? 'in set' : copyId ? 'in library' : ''}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}
      </div>

      {creating && (
        <SongFormDialog
          bandId={setlist.bandId}
          onClose={() => setCreating(false)}
          onSaved={(song) => add.mutate({ type: 'song', songId: song.id })}
        />
      )}
    </div>
  )
}

function GroupHeading({ id, hint, children }: { id: string; hint?: string; children: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 mb-1 bg-ink/90 px-3 py-1.5 backdrop-blur">
      <h3 id={id} className="text-xs font-semibold tracking-wider whitespace-nowrap text-white/55 uppercase">
        {children}
      </h3>
      {hint && <p className="mt-0.5 text-xs text-white/40">{hint}</p>}
    </div>
  )
}

function TitleForm({
  label,
  placeholder,
  hint,
  initial = '',
  withLength,
  lengthLabel = 'Length (optional)',
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  label: string
  placeholder?: string
  hint?: string
  initial?: string
  withLength?: boolean
  lengthLabel?: string
  submitLabel: string
  pending: boolean
  error: unknown
  onSubmit: (title: string, durationSec: number | null) => Promise<unknown>
}) {
  const [title, setTitle] = useState(initial)
  const [length, setLength] = useState('')
  const [lengthError, setLengthError] = useState<string>()

  function submit(e: FormEvent) {
    e.preventDefault()
    const durationSec = parseDuration(length)
    if (durationSec === undefined) return setLengthError('Use minutes:seconds, e.g. 15:00')
    setLengthError(undefined)
    onSubmit(title.trim(), durationSec).then(
      () => {
        setTitle(initial)
        setLength('')
      },
      () => {}, // shown by the panel
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <TextField label={label} placeholder={placeholder} hint={hint} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} error={fieldError(error, 'title')} />
      {withLength && (
        <TextField label={lengthLabel} placeholder="m:ss" value={length} onChange={(e) => setLength(e.target.value)} error={lengthError ?? fieldError(error, 'durationSec')} />
      )}
      <Button type="submit" className="w-full" disabled={!title.trim() || pending}>
        {submitLabel}
      </Button>
    </form>
  )
}

