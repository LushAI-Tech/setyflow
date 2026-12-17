import { useState } from 'react'
import { useDebouncedValue } from '../lib/use-debounced-value'
import { useQuery } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { Alert, Button, Dialog, Select, TextArea, TextField } from '@setlist/design-system'
import { type Song, type SongInput, type SongTheme, useCreateSong, useUpdateSong } from '../api/songs'
import { ALL_KEYS, formatDuration, parseDuration, timeSignatureOptions } from '../lib/music'
import { ComposedBy, type Composer } from './ComposedBy'
import { ChordChart } from './ChordChart'
import { ThemePicker } from './ThemePicker'
import { type CreditDraft, WritersField } from './WritersField'
import { fieldError, formError } from '../lib/errors'
import { type CatalogSong, catalogSearchQueryOptions } from '../api/catalog'
import { writerNames } from '../api/writers'

type Draft = Record<
  'title' | 'artist' | 'key' | 'bpm' | 'timeSignature' | 'duration' | 'capo' | 'tuning' | 'theme' | 'chart' | 'referenceUrl' | 'tags' | 'notes',
  string
>

const toDraft = (song?: Song): Draft => ({
  title: song?.title ?? '',
  artist: song?.artist ?? '',
  key: song?.key ?? '',
  bpm: song?.bpm?.toString() ?? '',
  timeSignature: song?.timeSignature ?? '',
  duration: song?.durationSec != null ? formatDuration(song.durationSec) : '',
  capo: song?.capo?.toString() ?? '',
  tuning: song?.tuning ?? '',
  theme: song?.theme ?? '',
  chart: song?.chart ?? '',
  referenceUrl: song?.referenceUrl ?? '',
  tags: song?.tags.join(', ') ?? '',
  notes: song?.notes ?? '',
})

const SHOWN_FIELDS = ['title', 'artist', 'key', 'bpm', 'timeSignature', 'durationSec', 'capo', 'tuning', 'theme', 'chart', 'referenceUrl', 'tags', 'notes', 'writers']

const CHART_HINT = 'ChordPro: chords in brackets before the syllable, e.g. [G]Headlights on the [Em]river. {soc} … {eoc} marks a chorus, {c: Build} a cue.'

/**
 * Create a song in a library (`bandId` null = personal), or edit `song`.
 * Calls `onSaved` with the saved song. Mount it only while open
 * (`{open && <SongFormDialog … />}`) so each opening starts from fresh state.
 */
export function SongFormDialog({
  open = true,
  onClose,
  song,
  bandId = null,
  onSaved,
}: {
  open?: boolean
  onClose: () => void
  song?: Song
  bandId?: string | null
  onSaved?: (song: Song) => void
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(song))
  const [credits, setCredits] = useState<CreditDraft[]>(() => song?.writers.map((w) => ({ id: w.id, name: w.name, role: w.role })) ?? [])
  // New songs only. Picked authors are kept while one is on, in case it's turned off again.
  const [composer, setComposer] = useState<Composer | null>(null)
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof Draft | 'writers', string>>>({})
  const [showPreview, setShowPreview] = useState(false)
  // New songs only: offer the catalog's details when the title matches an entry.
  const [usedCatalog, setUsedCatalog] = useState<string | null>(null)
  const titleQuery = useDebouncedValue(draft.title.trim())
  const catalog = useQuery({
    ...catalogSearchQueryOptions(titleQuery),
    enabled: !song && titleQuery.length >= 3,
    placeholderData: undefined,
  })
  const catalogMatch = catalog.data?.find((c) => c.title.toLowerCase() === titleQuery.toLowerCase())

  /** Fills empty fields (and writers, if none yet) from a catalog entry. */
  function applyCatalogDetails(entry: CatalogSong) {
    setDraft((d) => ({
      ...d,
      title: entry.title,
      artist: d.artist || entry.originalArtist || '',
      key: d.key || entry.key || '',
      bpm: d.bpm || (entry.bpm?.toString() ?? ''),
      timeSignature: d.timeSignature || entry.timeSignature || '',
      theme: d.theme || entry.theme || '',
      duration: d.duration || (entry.durationSec != null ? formatDuration(entry.durationSec) : ''),
      referenceUrl: d.referenceUrl || entry.referenceUrl || '',
      chart: d.chart || entry.chart || '',
    }))
    if (!credits.length) setCredits(entry.writers.map((w) => ({ id: w.id, name: w.name, role: w.role })))
    setUsedCatalog(entry.id)
  }
  const create = useCreateSong()
  const update = useUpdateSong()
  const mutation = song ? update : create

  const set = (field: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }))

  function toInput(): SongInput | null {
    const errors: typeof localErrors = {}
    const int = (field: keyof Draft, label: string) => {
      if (!draft[field].trim()) return null
      const n = Number(draft[field])
      if (!Number.isInteger(n)) errors[field] = `${label} must be a whole number`
      return n
    }
    const durationSec = parseDuration(draft.duration)
    if (durationSec === undefined) errors.duration = 'Use minutes:seconds, e.g. 3:45'
    if (!draft.title.trim()) errors.title = 'Give the song a title'
    if (!draft.theme) errors.theme = 'Pick a theme'
    // Required: who wrote it, and what to play.
    if (!composer && !credits.length) errors.writers = 'Add at least one author or composer'
    if (!draft.chart.trim()) errors.chart = 'Add the lyrics and chords'
    const input: SongInput = {
      title: draft.title.trim(),
      artist: draft.artist.trim() || null,
      key: draft.key || null,
      bpm: int('bpm', 'BPM'),
      timeSignature: draft.timeSignature.trim() || null,
      durationSec: durationSec ?? null,
      capo: int('capo', 'Capo'),
      tuning: draft.tuning.trim() || null,
      theme: (draft.theme as SongTheme) || null,
      chart: draft.chart.trim() ? draft.chart : null,
      referenceUrl: draft.referenceUrl.trim() || null,
      tags: draft.tags.split(',').map((t) => t.trim()).filter(Boolean),
      notes: draft.notes.trim() || null,
      writers: composer
        ? [composer === 'me' ? { me: true, role: 'words_and_music' } : { band: true, role: 'words_and_music' }]
        : credits.map((c) => (c.id ? { writerId: c.id, role: c.role } : { name: c.name, role: c.role })),
    }
    setLocalErrors(errors)
    return Object.keys(errors).length ? null : input
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const input = toInput()
    if (!input) return
    const onSuccess = (saved: Song) => {
      onSaved?.(saved)
      onClose()
    }
    if (song) update.mutate({ id: song.id, ...input }, { onSuccess })
    else create.mutate({ ...input, bandId }, { onSuccess })
  }

  const err = (field: keyof Draft, apiField: string = field) => localErrors[field] ?? fieldError(mutation.error, apiField)
  const topError = formError(mutation.error, SHOWN_FIELDS)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={song ? 'Edit song' : 'New song'}
      description="These are the song’s defaults. Each setlist can override key, tempo and the rest for one show."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="song-form" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : song ? 'Save changes' : 'Add song'}
          </Button>
        </>
      }
    >
      <form id="song-form" onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        {topError && <Alert className="sm:col-span-6">{topError}</Alert>}
        <TextField className="sm:col-span-4" label="Title" value={draft.title} onChange={set('title')} error={err('title')} autoFocus maxLength={200} required />
        <TextField className="sm:col-span-2" label="Performed by" placeholder="Artist, for covers" value={draft.artist} onChange={set('artist')} error={err('artist')} maxLength={200} />
        {catalogMatch && usedCatalog !== catalogMatch.id && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-violet/40 bg-violet/10 px-4 py-3 text-sm sm:col-span-6" role="status">
            <span className="min-w-0 flex-1 text-white/85">
              In the catalog: <strong className="font-medium text-white">{catalogMatch.title}</strong>
              {[catalogMatch.originalArtist, catalogMatch.year, writerNames(catalogMatch.writers)].filter(Boolean).map((part) => ` · ${part}`)}
            </span>
            <button type="button" className="font-medium text-violet hover:underline" onClick={() => applyCatalogDetails(catalogMatch)}>
              Use these details
            </button>
          </div>
        )}
        <ThemePicker className="sm:col-span-6" value={draft.theme} onChange={(theme) => set('theme')({ target: { value: theme } })} error={err('theme')} />
        <div
          // New songs: one box around both ways to say who wrote it.
          {...(!song && { role: 'group', 'aria-label': 'Who wrote it' })}
          className={['sm:col-span-6', song ? '' : 'space-y-4 rounded-2xl border border-white/15 bg-white/5 p-4'].join(' ')}
        >
          {!song && <ComposedBy value={composer} onChange={setComposer} bandId={bandId} />}
          {!song && !composer && (
            <p className="flex items-center gap-3 text-sm font-medium text-white/60 before:h-px before:flex-1 before:bg-white/15 after:h-px after:flex-1 after:bg-white/15">OR</p>
          )}
          {!composer && <WritersField required value={credits} onChange={setCredits} error={localErrors.writers ?? fieldError(mutation.error, 'writers')} />}
        </div>
        <Select className="sm:col-span-2" label="Key" value={draft.key} onChange={set('key')} error={err('key')}>
          <option value="">Not set</option>
          {ALL_KEYS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </Select>
        <TextField className="sm:col-span-2" label="BPM" inputMode="numeric" value={draft.bpm} onChange={set('bpm')} error={err('bpm')} placeholder="120" />
        <TextField className="sm:col-span-2" label="Length" placeholder="3:45" value={draft.duration} onChange={set('duration')} error={err('duration', 'durationSec')} />
        <Select className="sm:col-span-2" label="Time signature" value={draft.timeSignature} onChange={set('timeSignature')} error={err('timeSignature')}>
          <option value="">Not set</option>
          {timeSignatureOptions(draft.timeSignature).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        <TextField className="sm:col-span-2" label="Capo" inputMode="numeric" placeholder="0" value={draft.capo} onChange={set('capo')} error={err('capo')} />
        <TextField className="sm:col-span-2" label="Tuning" placeholder="Standard" value={draft.tuning} onChange={set('tuning')} error={err('tuning')} maxLength={50} />
        <TextField className="sm:col-span-3" label="Tags" placeholder="opener, high energy" hint="Separate with commas" value={draft.tags} onChange={set('tags')} error={err('tags')} />
        <TextField className="sm:col-span-3" label="Reference link" type="url" placeholder="https://…" value={draft.referenceUrl} onChange={set('referenceUrl')} error={err('referenceUrl')} />

        <div className="sm:col-span-6">
          <TextArea
            label="Chart (lyrics & chords)"
            required
            mono
            style={{ height: 300 }}
            value={draft.chart}
            onChange={set('chart')}
            error={err('chart')}
            hint={CHART_HINT}
            placeholder={'{soc}\n[G]Drive on, [D/F#]drive on\n{eoc}'}
          />
          {draft.chart.trim() && (
            <div className="mt-3">
              <button type="button" className="text-sm text-violet hover:underline" onClick={() => setShowPreview((v) => !v)}>
                {showPreview ? 'Hide preview' : 'Preview chart'}
              </button>
              {showPreview && (
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-4">
                  <ChordChart source={draft.chart} />
                </div>
              )}
            </div>
          )}
        </div>
        <TextArea className="sm:col-span-6" label="Notes" rows={3} value={draft.notes} onChange={set('notes')} error={err('notes')} />
      </form>
    </Dialog>
  )
}
