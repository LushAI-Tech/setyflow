import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Dialog } from '@setlist/design-system'
import { bandsQueryOptions } from '../api/bands'
import { songsQueryOptions, useCopySong, type Song } from '../api/songs'
import { errorMessage } from '../lib/errors'
import { LibraryPicker } from './LibraryPicker'

/** Copies a song into another library the user can use (a band, or their personal one). */
export function CopySongDialog({ song, onClose }: { song: Song; onClose: () => void }) {
  const bands = useQuery(bandsQueryOptions)
  const copy = useCopySong()
  const navigate = useNavigate()

  // Every library except the one the song is in. `null` = personal.
  const targets: (string | null)[] = [
    ...(song.bandId ? [null] : []),
    ...(bands.data ?? []).filter((b) => b.id !== song.bandId).map((b) => b.id),
  ]
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  // Until the user picks, default to the first library on offer (bands may still be loading).
  const target = picked !== undefined ? picked : targets.length ? targets[0] : undefined
  const targetName = target === null ? 'your personal library' : bands.data?.find((b) => b.id === target)?.name

  // Warn (but allow) when the target already has a song with this title.
  const sameTitle = useQuery({
    ...songsQueryOptions({ bandId: target ?? null, q: song.title, archived: 'all' }),
    enabled: target !== undefined,
    placeholderData: undefined,
  })
  const duplicate = sameTitle.data?.some((s) => s.title.trim().toLowerCase() === song.title.trim().toLowerCase())

  function submit(e: FormEvent) {
    e.preventDefault()
    if (target === undefined) return
    copy.mutate({ id: song.id, bandId: target }, { onSuccess: (created) => navigate(`/my-songs/${created.id}`) })
  }

  const noTarget = !bands.isPending && target === undefined
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Copy “${song.title}”`}
      description="The copy is separate: changing one won’t change the other. Writers, chart, key and notes all come along."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {!noTarget && (
            <Button type="submit" form="copy-song-form" disabled={target === undefined || copy.isPending}>
              {copy.isPending ? 'Copying…' : 'Copy song'}
            </Button>
          )}
        </>
      }
    >
      {noTarget ? (
        <p className="text-white/75">
          This song is in your only library. <Link to="/my-bands" className="text-violet hover:underline">Create or join a band</Link>{' '}
          to copy songs into it.
        </p>
      ) : (
        <form id="copy-song-form" onSubmit={submit} className="space-y-4">
          <LibraryPicker
            label="Copy to"
            value={target ?? null}
            onChange={setPicked}
            hidePersonal={!song.bandId}
            excludeBandId={song.bandId}
          />
          {duplicate && targetName && (
            <Alert tone="info">
              {targetName[0].toUpperCase() + targetName.slice(1)} already has a song called “{song.title}”. You can still copy it.
            </Alert>
          )}
          {copy.error && <Alert>{errorMessage(copy.error)}</Alert>}
        </form>
      )}
    </Dialog>
  )
}
