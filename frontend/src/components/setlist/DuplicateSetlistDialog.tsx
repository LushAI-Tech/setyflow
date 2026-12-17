import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { Alert, Button, Dialog, TextField } from '@setlist/design-system'
import { type Setlist, useDuplicateSetlist } from '../../api/setlists'
import { fieldError, formError } from '../../lib/errors'

/** Copies a setlist for another show: asks for that show's date, then opens the copy. */
export function DuplicateSetlistDialog({ setlist, onClose }: { setlist: Setlist; onClose: () => void }) {
  const [name, setName] = useState(`${setlist.name} (copy)`.slice(0, 200))
  const [eventDate, setEventDate] = useState('')
  const [dateMissing, setDateMissing] = useState(false)
  const duplicate = useDuplicateSetlist(setlist.id)
  const navigate = useNavigate()

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!eventDate) return setDateMissing(true)
    duplicate.mutate(
      { name: name.trim(), eventDate },
      {
        onSuccess: (copy) => {
          onClose()
          navigate(`/setlists/${copy.id}`)
        },
      },
    )
  }

  const topError = formError(duplicate.error, ['name', 'eventDate'])
  return (
    <Dialog
      open
      onClose={onClose}
      title="Duplicate setlist"
      description="Copies the running order, venue and notes as a new draft. Sharing and played songs aren’t copied."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="duplicate-form" disabled={!name.trim() || duplicate.isPending}>
            {duplicate.isPending ? 'Duplicating…' : 'Duplicate'}
          </Button>
        </>
      }
    >
      <form id="duplicate-form" onSubmit={submit} noValidate className="space-y-4">
        {topError && <Alert>{topError}</Alert>}
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={fieldError(duplicate.error, 'name')} maxLength={200} required />
        <TextField
          label="Date"
          type="date"
          value={eventDate}
          onChange={(e) => {
            setEventDate(e.target.value)
            setDateMissing(false)
          }}
          error={dateMissing ? 'Pick a date' : fieldError(duplicate.error, 'eventDate')}
          className="[color-scheme:dark]"
          required
        />
      </form>
    </Dialog>
  )
}
