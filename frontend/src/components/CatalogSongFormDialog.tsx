import { useState } from 'react'
import type { FormEvent } from 'react'
import { Alert, Button, Checkbox, Dialog, Select, TextArea, TextField } from '@setlist/design-system'
import {
  type AdminCatalogSong,
  type CatalogSongInput,
  useCreateCatalogSong,
  useUpdateCatalogSong,
} from '../api/catalog'
import type { SongTheme } from '../api/songs'
import { ApiError } from '../lib/api'
import { fieldError, formError } from '../lib/errors'
import { ALL_KEYS, formatDuration, parseDuration, timeSignatureOptions } from '../lib/music'
import { type CreditDraft, WritersField } from './WritersField'
import { ThemePicker } from './ThemePicker'

type Draft = Record<'title' | 'originalArtist' | 'year' | 'key' | 'bpm' | 'timeSignature' | 'theme' | 'duration' | 'referenceUrl' | 'chart', string>

const toDraft = (song?: AdminCatalogSong): Draft => ({
  title: song?.title ?? '',
  originalArtist: song?.originalArtist ?? '',
  year: song?.year?.toString() ?? '',
  key: song?.key ?? '',
  bpm: song?.bpm?.toString() ?? '',
  timeSignature: song?.timeSignature ?? '',
  theme: song?.theme ?? '',
  duration: song?.durationSec != null ? formatDuration(song.durationSec) : '',
  referenceUrl: song?.referenceUrl ?? '',
  chart: song?.chart ?? '',
})

const SHOWN_FIELDS = ['title', 'originalArtist', 'year', 'key', 'bpm', 'timeSignature', 'theme', 'durationSec', 'referenceUrl', 'chart', 'writers']

/**
 * Admin: add a catalog song (published at once) or edit `song`. For a draft,
 * "Save and publish" saves the edits and publishes in one step.
 */
export function CatalogSongFormDialog({ song, onClose }: { song?: AdminCatalogSong; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(song))
  const [publicDomain, setPublicDomain] = useState(song?.publicDomain ?? true)
  const [credits, setCredits] = useState<CreditDraft[]>(() => song?.writers.map((w) => ({ id: w.id, name: w.name, role: w.role })) ?? [])
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof Draft, string>>>({})
  const create = useCreateCatalogSong()
  const update = useUpdateCatalogSong()
  const mutation = song ? update : create
  const [lastPublish, setLastPublish] = useState(false)

  const set = (field: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [field]: e.target.value }))

  function toInput(): CatalogSongInput | null {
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
    const input: CatalogSongInput = {
      title: draft.title.trim(),
      originalArtist: draft.originalArtist.trim() || null,
      year: int('year', 'Year'),
      key: draft.key || null,
      bpm: int('bpm', 'BPM'),
      timeSignature: draft.timeSignature.trim() || null,
      theme: (draft.theme as SongTheme) || null,
      durationSec: durationSec ?? null,
      referenceUrl: draft.referenceUrl.trim() || null,
      publicDomain,
      chart: publicDomain && draft.chart.trim() ? draft.chart : null,
      writers: credits.map((c) => (c.id ? { writerId: c.id, role: c.role } : { name: c.name, role: c.role })),
    }
    setLocalErrors(errors)
    return Object.keys(errors).length ? null : input
  }

  function save(publish: boolean, allowDuplicate = false) {
    const input = toInput()
    if (!input) return
    setLastPublish(publish)
    if (song) update.mutate({ id: song.id, ...input, ...(publish ? { status: 'published' } : {}), allowDuplicate }, { onSuccess: onClose })
    else create.mutate({ ...input, allowDuplicate }, { onSuccess: onClose })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    save(false)
  }

  const duplicate = mutation.error instanceof ApiError && mutation.error.status === 409
  const err = (field: keyof Draft, apiField: string = field) => localErrors[field] ?? (duplicate ? undefined : fieldError(mutation.error, apiField))
  const topError = duplicate ? undefined : formError(mutation.error, SHOWN_FIELDS)
  const isDraft = song?.status === 'draft'

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={song ? 'Edit catalog song' : 'New catalog song'}
      description={
        song
          ? 'Changes show for everyone once the song is published. Songs already added to libraries keep their own copy.'
          : 'Published at once for everyone to add to their libraries. Facts only: lyrics and chords just for public-domain songs.'
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {isDraft && (
            <Button variant="outline" type="submit" form="catalog-song-form" disabled={mutation.isPending}>
              Save draft
            </Button>
          )}
          <Button
            type={isDraft ? 'button' : 'submit'}
            form="catalog-song-form"
            onClick={isDraft ? () => save(true) : undefined}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? 'Saving…' : isDraft ? 'Save and publish' : song ? 'Save changes' : 'Publish song'}
          </Button>
        </>
      }
    >
      <form id="catalog-song-form" onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        {topError && <Alert className="sm:col-span-6">{topError}</Alert>}
        {duplicate && (
          <Alert tone="info" className="sm:col-span-6">
            A published song already has this title and original artist.{' '}
            <button type="button" className="font-medium underline" onClick={() => save(lastPublish || !song, true)}>
              {song ? 'Save anyway' : 'Publish anyway'}
            </button>
          </Alert>
        )}
        {song?.reviewNote && (
          <p className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/75 sm:col-span-6">
            <span className="text-white/50">Importer’s note: </span>
            {song.reviewNote}
          </p>
        )}
        <TextField className="sm:col-span-4" label="Title" value={draft.title} onChange={set('title')} error={err('title')} autoFocus maxLength={200} required />
        <TextField className="sm:col-span-2" label="Year" inputMode="numeric" placeholder="1779" value={draft.year} onChange={set('year')} error={err('year')} />
        <TextField
          className="sm:col-span-6"
          label="Original artist"
          placeholder="Leave empty for traditional songs"
          value={draft.originalArtist}
          onChange={set('originalArtist')}
          error={err('originalArtist')}
          maxLength={200}
        />
        <ThemePicker className="sm:col-span-6" value={draft.theme} onChange={(theme) => set('theme')({ target: { value: theme } })} error={err('theme')} />
        <div className="sm:col-span-6">
          <WritersField value={credits} onChange={setCredits} error={fieldError(mutation.error, 'writers')} />
        </div>
        <Select className="sm:col-span-2" label="Original key" value={draft.key} onChange={set('key')} error={err('key')}>
          <option value="">Not set</option>
          {ALL_KEYS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </Select>
        <TextField className="sm:col-span-2" label="BPM" inputMode="numeric" placeholder="120" value={draft.bpm} onChange={set('bpm')} error={err('bpm')} />
        <TextField className="sm:col-span-2" label="Length" placeholder="3:45" value={draft.duration} onChange={set('duration')} error={err('duration', 'durationSec')} />
        <Select className="sm:col-span-2" label="Time signature" value={draft.timeSignature} onChange={set('timeSignature')} error={err('timeSignature')}>
          <option value="">Not set</option>
          {timeSignatureOptions(draft.timeSignature).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        <TextField className="sm:col-span-4" label="Reference link" type="url" placeholder="https://…" value={draft.referenceUrl} onChange={set('referenceUrl')} error={err('referenceUrl')} />
        <div className="sm:col-span-6">
          <Checkbox label="Public domain (allows lyrics and chords)" checked={publicDomain} onChange={(e) => setPublicDomain(e.target.checked)} />
        </div>
        {publicDomain && (
          <TextArea
            className="sm:col-span-6"
            label="Chart (lyrics & chords)"
            mono
            style={{ height: 300 }}
            value={draft.chart}
            onChange={set('chart')}
            error={err('chart')}
            hint="Only for songs whose words and music are both out of copyright."
          />
        )}
      </form>
    </Dialog>
  )
}
