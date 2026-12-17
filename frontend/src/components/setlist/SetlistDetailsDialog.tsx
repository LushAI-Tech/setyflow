import { useState } from 'react'
import type { FormEvent } from 'react'
import { Alert, Button, Dialog, Select, TextArea, TextField } from '@setlist/design-system'
import { type Setlist, type SetlistStatus, useUpdateSetlist } from '../../api/setlists'
import { fieldError, formError } from '../../lib/errors'
import { datePassed } from '../../lib/setlist-format'

export function SetlistDetailsDialog({ setlist, onClose }: { setlist: Setlist; onClose: () => void }) {
  const [name, setName] = useState(setlist.name)
  const [eventDate, setEventDate] = useState(setlist.eventDate ?? '')
  const [dateMissing, setDateMissing] = useState(false)
  const [venue, setVenue] = useState(setlist.venue ?? '')
  const [target, setTarget] = useState(setlist.targetDurationSec != null ? String(Math.round(setlist.targetDurationSec / 60)) : '')
  const [status, setStatus] = useState<SetlistStatus>(setlist.status)
  // Sent only when changed: a past date shows Performed without it being marked so,
  // and moving that date ahead should bring back what it was marked.
  const [statusChanged, setStatusChanged] = useState(false)
  const [notes, setNotes] = useState(setlist.notes ?? '')
  const [targetError, setTargetError] = useState<string>()
  const update = useUpdateSetlist(setlist.id)

  function submit(e: FormEvent) {
    e.preventDefault()
    setDateMissing(!eventDate)
    const minutes = target.trim() ? Number(target) : null
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
      return setTargetError('Whole minutes, e.g. 90')
    }
    setTargetError(undefined)
    if (!eventDate) return
    update.mutate(
      {
        name: name.trim(),
        eventDate,
        venue: venue.trim() || null,
        targetDurationSec: minutes === null ? null : minutes * 60,
        ...(statusChanged && !passed && { status }),
        notes: notes.trim() || null,
      },
      { onSuccess: onClose },
    )
  }

  const passed = datePassed(eventDate)
  const top = formError(update.error, ['name', 'eventDate', 'venue', 'targetDurationSec', 'notes'])
  return (
    <Dialog
      open
      onClose={onClose}
      title="Setlist details"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="details-form" disabled={!name.trim() || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="details-form" onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {top && <Alert className="sm:col-span-2">{top}</Alert>}
        <TextField className="sm:col-span-2" label="Name" value={name} onChange={(e) => setName(e.target.value)} error={fieldError(update.error, 'name')} maxLength={200} autoFocus required />
        <TextField
          label="Date"
          type="date"
          className="[color-scheme:dark]"
          value={eventDate}
          onChange={(e) => {
            setEventDate(e.target.value)
            setDateMissing(false)
          }}
          error={dateMissing ? 'Pick a date' : fieldError(update.error, 'eventDate')}
          required
        />
        <TextField label="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} error={fieldError(update.error, 'venue')} maxLength={200} />
        <TextField label="Target length (minutes)" inputMode="numeric" placeholder="90" value={target} onChange={(e) => setTarget(e.target.value)} error={targetError ?? fieldError(update.error, 'targetDurationSec')} />
        <Select
          label="Status"
          value={passed ? 'performed' : status}
          disabled={passed}
          hint={passed ? 'The date has passed, so it counts as performed.' : undefined}
          onChange={(e) => {
            setStatus(e.target.value as SetlistStatus)
            setStatusChanged(true)
          }}
        >
          <option value="draft">Draft</option>
          <option value="ready">Ready</option>
          <option value="performed">Performed</option>
        </Select>
        <TextArea className="sm:col-span-2" label="Notes" rows={3} placeholder="Load-in 6pm, soundcheck 7pm…" value={notes} onChange={(e) => setNotes(e.target.value)} error={fieldError(update.error, 'notes')} />
      </form>
    </Dialog>
  )
}
