import { useDeferredValue, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, fieldClasses, TextField } from '@setlist/design-system'
import { bandsQueryOptions } from '../../api/bands'
import { librarySearchQueryOptions, type Setlist, useAddItem } from '../../api/setlists'
import { formatDuration, parseDuration } from '../../lib/music'
import { useAuthStore } from '../../stores/auth-store'
import { CoffeeIcon, DividerIcon, MusicIcon, NoteIcon, PlusIcon, SearchIcon, StarIcon } from '../icons'
import { errorMessage, fieldError } from '../../lib/errors'
import { SongFormDialog } from '../SongFormDialog'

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
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="What to add">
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
              'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition',
              mode === m.mode ? 'bg-white text-ink' : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white',
            ].join(' ')}
          >
            {m.icon}
            {m.label}
          </button>
        ))}
      </div>

      {add.error && <Alert className="mb-4">{fieldError(add.error, 'songId') ?? errorMessage(add.error)}</Alert>}

      {mode === 'song' && <SongPicker setlist={setlist} onPick={(songId) => add.mutate({ type: 'song', songId })} pending={add.isPending} />}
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

function SongPicker({ setlist, onPick, pending }: { setlist: Setlist; onPick: (songId: string) => void; pending: boolean }) {
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const results = useQuery(librarySearchQueryOptions(setlist.id, q))
  const [creating, setCreating] = useState(false)
  const add = useAddItem(setlist.id)
  const me = useAuthStore((s) => s.user)
  const bands = useQuery(bandsQueryOptions)
  // Creating a library song needs access to the library itself, which guests don't have.
  const ownsLibrary = setlist.bandId ? !!bands.data?.some((b) => b.id === setlist.bandId) : setlist.ownerUserId === me?.id
  const used = new Set(setlist.items.map((i) => i.songId).filter(Boolean))

  return (
    <div>
      <div className="relative mb-3">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
        <input
          type="search"
          aria-label={`Search ${setlist.band ? setlist.band.name + '’s' : 'the'} songs`}
          placeholder={`Search ${setlist.band ? setlist.band.name + '’s' : 'your'} songs`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={fieldClasses({ extra: 'h-11 pl-11' })}
        />
      </div>
      {results.isError ? (
        <Alert>{errorMessage(results.error)}</Alert>
      ) : results.data?.length === 0 ? (
        <p className="px-1 py-3 text-sm text-white/60">
          {q ? `No songs match “${q}”.` : 'The library is empty.'}{' '}
          {ownsLibrary && (
            <button type="button" className="text-violet hover:underline" onClick={() => setCreating(true)}>
              Create {q ? `“${q}”` : 'a song'}
            </button>
          )}
        </p>
      ) : (
        <ul className={['max-h-72 space-y-1 overflow-y-auto', results.isPlaceholderData ? 'opacity-60' : ''].join(' ')}>
          {results.data?.map((song) => (
            <li key={song.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => onPick(song.id)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10 disabled:opacity-50"
              >
                <PlusIcon size={16} className="shrink-0 text-white/50" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{song.title}</span>
                  {song.artist && <span className="block truncate text-sm text-white/55">{song.artist}</span>}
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
      {ownsLibrary && results.data && results.data.length > 0 && (
        <button type="button" className="mt-3 px-1 text-sm text-violet hover:underline" onClick={() => setCreating(true)}>
          + New song in the library
        </button>
      )}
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
    <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <TextField className="flex-1" label={label} placeholder={placeholder} hint={hint} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} error={fieldError(error, 'title')} />
      {withLength && (
        <TextField className="sm:w-36" label={lengthLabel} placeholder="m:ss" value={length} onChange={(e) => setLength(e.target.value)} error={lengthError ?? fieldError(error, 'durationSec')} />
      )}
      <Button type="submit" className="sm:mt-7" disabled={!title.trim() || pending}>
        {submitLabel}
      </Button>
    </form>
  )
}

