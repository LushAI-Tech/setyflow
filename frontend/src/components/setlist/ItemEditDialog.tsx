import { useState } from 'react'
import type { FormEvent } from 'react'
import { Alert, Button, Dialog, Select, TextArea, TextField } from '@setlist/design-system'
import { type ItemUpdate, type SetlistItem, type Transition, useUpdateItem } from '../../api/setlists'
import { ALL_KEYS, formatDuration, parseDuration } from '../../lib/music'
import { ITEM_LABEL } from '../../lib/setlist-format'
import { fieldError, formError } from '../../lib/errors'
import { itemTitle } from './item-utils'

/**
 * Edits one item. For a library song, empty fields mean "use the song's
 * default" (shown as the placeholder); typing a value overrides it for this show.
 */
export function ItemEditDialog({ setlistId, item, onClose }: { setlistId: string; item: SetlistItem; onClose: () => void }) {
  const song = item.song
  const isSong = item.type === 'song'
  const [title, setTitle] = useState(item.title ?? '')
  const [key, setKey] = useState(item.key ?? '')
  const [bpm, setBpm] = useState(item.bpm?.toString() ?? '')
  const [length, setLength] = useState(item.durationSec != null ? formatDuration(item.durationSec) : '')
  const [capo, setCapo] = useState(item.capo?.toString() ?? '')
  const [tuning, setTuning] = useState(item.tuning ?? '')
  const [leadVocal, setLeadVocal] = useState(item.leadVocal ?? '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [transition, setTransition] = useState<Transition>(item.transition)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const update = useUpdateItem(setlistId)

  function submit(e: FormEvent) {
    e.preventDefault()
    const local: Record<string, string> = {}
    const int = (v: string, field: string, label: string) => {
      if (!v.trim()) return null
      const n = Number(v)
      if (!Number.isInteger(n)) local[field] = `${label} must be a whole number`
      return n
    }
    const durationSec = parseDuration(length)
    if (durationSec === undefined) local.durationSec = 'Use minutes:seconds, e.g. 3:45'
    if (isSong && !song && !title.trim()) local.title = 'A one-off song needs a title'

    const input: ItemUpdate = item.type === 'note' ? {} : { notes: notes.trim() || null }
    // Library songs take their title from the song; everything else has its own.
    if (!song) input.title = title.trim() || null
    if (isSong) {
      Object.assign(input, {
        key: key || null,
        bpm: int(bpm, 'bpm', 'BPM'),
        capo: int(capo, 'capo', 'Capo'),
        tuning: tuning.trim() || null,
        leadVocal: leadVocal.trim() || null,
        transition,
      })
    }
    if (item.type === 'song' || item.type === 'break') input.durationSec = durationSec ?? null

    setErrors(local)
    if (Object.keys(local).length) return
    update.mutate({ itemId: item.id, ...input }, { onSuccess: onClose })
  }

  const err = (field: string) => errors[field] ?? fieldError(update.error, field)
  const top = formError(update.error, ['title', 'key', 'bpm', 'durationSec', 'capo', 'tuning', 'leadVocal', 'notes'])
  const songDefault = (v: string | number | null | undefined) => (v != null && v !== '' ? `Song: ${v}` : 'Not set')

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Edit ${song ? `“${song.title}”` : ITEM_LABEL[item.type].toLowerCase()}`}
      description={song ? 'Changes apply to this setlist only. Leave a field empty to use the song’s default.' : undefined}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="item-form" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="item-form" onSubmit={submit} noValidate className="grid grid-cols-2 gap-4">
        {top && <Alert className="col-span-2">{top}</Alert>}
        {!song && (
          <TextField
            className="col-span-2"
            label={isSong ? 'Song title' : item.type === 'note' ? 'Note' : 'Label'}
            value={title}
            placeholder={itemTitle({ ...item, title: null })}
            onChange={(e) => setTitle(e.target.value)}
            error={err('title')}
            maxLength={200}
            autoFocus
          />
        )}
        {isSong && (
          <>
            <Select label="Key" value={key} onChange={(e) => setKey(e.target.value)} error={err('key')}>
              <option value="">{song ? `Song default${song.key ? ` (${song.key})` : ''}` : 'Not set'}</option>
              {ALL_KEYS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </Select>
            <TextField label="BPM" inputMode="numeric" value={bpm} placeholder={songDefault(song?.bpm)} onChange={(e) => setBpm(e.target.value)} error={err('bpm')} />
          </>
        )}
        {(isSong || item.type === 'break') && (
          <TextField
            label="Length"
            value={length}
            placeholder={song?.durationSec != null ? `Song: ${formatDuration(song.durationSec)}` : 'm:ss'}
            onChange={(e) => setLength(e.target.value)}
            error={err('durationSec')}
          />
        )}
        {isSong && (
          <>
            <TextField label="Capo" inputMode="numeric" value={capo} placeholder={songDefault(song?.capo)} onChange={(e) => setCapo(e.target.value)} error={err('capo')} />
            <TextField label="Tuning" value={tuning} placeholder={songDefault(song?.tuning)} onChange={(e) => setTuning(e.target.value)} error={err('tuning')} maxLength={50} />
            <TextField label="Lead vocal" value={leadVocal} placeholder="Who sings it" onChange={(e) => setLeadVocal(e.target.value)} error={err('leadVocal')} maxLength={100} />
            <Select className="col-span-2" label="After this song" value={transition} onChange={(e) => setTransition(e.target.value as Transition)}>
              <option value="stop">Stop (normal ending)</option>
              <option value="segue">Segue straight into the next song</option>
              <option value="pause">Pause (talk, tune, change instruments)</option>
            </Select>
          </>
        )}
        {item.type !== 'note' && (
          <TextArea className="col-span-2" label="Notes for this show" rows={3} value={notes} placeholder={isSong ? 'Acoustic intro, extend the solo…' : undefined} onChange={(e) => setNotes(e.target.value)} error={err('notes')} />
        )}
      </form>
    </Dialog>
  )
}
