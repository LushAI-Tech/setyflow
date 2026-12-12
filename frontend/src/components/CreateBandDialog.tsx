import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Dialog, TextField } from '@setlist/design-system'
import { BAND_THEMES, type BandSummary, type BandTheme, useCreateBand } from '../api/bands'
import { errorMessage, fieldError } from '../lib/errors'
import { ThemePicker } from './ThemePicker'

/**
 * Creates a band you own. By default it then opens the band's page; pass
 * `onCreated` to stay put instead (e.g. picking the new band in another form).
 */
export function CreateBandDialog({ onClose, onCreated }: { onClose: () => void; onCreated?: (band: BandSummary) => void }) {
  const [name, setName] = useState('')
  // Most bands start out playing a bit of everything.
  const [theme, setTheme] = useState<BandTheme>('any')
  const create = useCreateBand()
  const navigate = useNavigate()

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate(
      { name: name.trim(), theme },
      {
        onSuccess: (band) => {
          if (onCreated) {
            onCreated(band)
            onClose()
          } else navigate(`/my-bands/${band.id}`)
        },
      },
    )
  }

  const error = fieldError(create.error, 'name') ?? (create.error && !fieldError(create.error, 'theme') ? errorMessage(create.error) : undefined)
  return (
    <Dialog
      open
      onClose={onClose}
      title="New band"
      description="You’ll be its owner. Add members by the email they use on Setyflow."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="band-form" disabled={!name.trim() || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create band'}
          </Button>
        </>
      }
    >
      <form id="band-form" onSubmit={submit} className="space-y-5">
        <TextField label="Band name" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus maxLength={100} />
        <ThemePicker options={BAND_THEMES} value={theme} onChange={setTheme} hint="What the band plays. Pick Any if it covers several themes." error={fieldError(create.error, 'theme')} />
      </form>
    </Dialog>
  )
}
