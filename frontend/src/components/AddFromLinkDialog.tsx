import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Dialog, TextField } from '@setlist/design-system'
import { useCreateCatalogSongFromLink } from '../api/catalog'
import { songLinkSitesQueryOptions } from '../api/song-links'
import { type Song, useAddSongFromLink } from '../api/songs'
import { errorMessage } from '../lib/errors'
import { CheckIcon } from './icons'
import { LibraryPicker } from './LibraryPicker'

/** How long the confirmation shows before the dialog moves on by itself. */
const SUCCESS_MS = 1600

/** Adds the song on a web page, lyrics included, to one of the user's libraries. */
export function AddSongFromLinkDialog({ bandId, onClose, onAdded }: { bandId: string | null; onClose: () => void; onAdded: (song: Song) => void }) {
  const [url, setUrl] = useState('')
  const [target, setTarget] = useState(bandId)
  const add = useAddSongFromLink()
  return (
    <LinkDialog
      description="Paste the link to a song’s page. Its title, singer, writers and lyrics are added to your library."
      url={url}
      onUrl={setUrl}
      pending={add.isPending}
      error={add.error}
      onClose={onClose}
      onSubmit={() => add.mutate({ url, bandId: target })}
      success={add.data && `“${add.data.title}” was added. Opening it…`}
      onDone={() => add.data && onAdded(add.data)}
    >
      <LibraryPicker label="Add to" value={target} onChange={setTarget} />
    </LinkDialog>
  )
}

/** Admin: publishes the song on a web page to the catalog. */
export function CatalogFromLinkDialog({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [url, setUrl] = useState('')
  const [publicDomain, setPublicDomain] = useState(true)
  const add = useCreateCatalogSongFromLink()
  return (
    <LinkDialog
      description="Paste the link to a song’s page. Its title, singer, writers and link are published to the catalog right away."
      url={url}
      onUrl={setUrl}
      pending={add.isPending}
      error={add.error}
      onClose={onClose}
      onSubmit={() => add.mutate({ url, publicDomain })}
      success={add.data && `“${add.data.title}” was published ${add.data.chart ? 'with' : 'without'} lyrics.`}
      onDone={onAdded}
    >
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" checked={publicDomain} onChange={(e) => setPublicDomain(e.target.checked)} className="mt-0.5 size-4 accent-violet" />
        <span>
          This song is in the public domain
          <span className="mt-0.5 block text-white/60">Its lyrics are included. Untick this if it isn’t: the catalog is shared with everyone, so they’re left out.</span>
        </span>
      </label>
    </LinkDialog>
  )
}

function LinkDialog({
  description,
  url,
  onUrl,
  pending,
  error,
  onClose,
  onSubmit,
  success,
  onDone,
  children,
}: {
  description: string
  url: string
  onUrl: (url: string) => void
  pending: boolean
  error: Error | null
  onClose: () => void
  onSubmit: () => void
  /** What was added, once it has been. */
  success: string | undefined
  /** Called shortly after `success` shows, or at once if the button is pressed again. */
  onDone: () => void
  children: ReactNode
}) {
  const sites = useQuery(songLinkSitesQueryOptions)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (success) onDone()
    else if (!pending) onSubmit()
  }

  // Closing the dialog first cancels this.
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  useEffect(() => {
    if (!success) return
    const timer = window.setTimeout(() => done.current(), SUCCESS_MS)
    return () => window.clearTimeout(timer)
  }, [success])

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add from a link"
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {success ? 'Close' : 'Cancel'}
          </Button>
          <Button
            type="submit"
            form="add-from-link-form"
            disabled={!url.trim() || pending}
            icon={success ? <CheckIcon size={16} /> : undefined}
            className={success ? 'bg-emerald-300!' : undefined}
          >
            {success ? 'Added' : pending ? 'Adding…' : 'Add song'}
          </Button>
        </>
      }
    >
      <form id="add-from-link-form" onSubmit={submit} className="space-y-4">
        <TextField
          label="Link"
          type="url"
          required
          autoFocus
          placeholder="https://"
          value={url}
          readOnly={pending || Boolean(success)}
          onChange={(e) => onUrl(e.target.value)}
          hint={sites.data?.length ? `Supported sites so far: ${sites.data.join(', ')}` : undefined}
        />
        {children}
        {error && <Alert>{errorMessage(error)}</Alert>}
        {/* Always there, so screen readers announce what appears in it. */}
        <div role="status">
          {success && (
            <p className="flex items-center gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-400/15 px-4 py-3 text-sm text-emerald-200">
              <CheckIcon size={18} className="shrink-0" />
              <span className="min-w-0 wrap-anywhere">{success}</span>
            </p>
          )}
        </div>
      </form>
    </Dialog>
  )
}
