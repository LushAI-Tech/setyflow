import { type FormEvent, useRef, useState } from 'react'
import { Alert, Button, TextField } from '@setlist/design-system'
import { useRemoveAvatar, useSetAvatar, useUpdateProfile } from '../api/profile'
import { PageHeader } from '../components/AppShell'
import { ImageIcon, TrashIcon } from '../components/icons'
import { Avatar } from '../components/UserMenu'
import { errorMessage, fieldError } from '../lib/errors'
import { IMAGE_ACCEPT, prepareImage } from '../lib/image'
import { useConfirm } from '../lib/use-confirm'
import { useAuthStore } from '../stores/auth-store'

/** Avatars are square, 512 px and at most 200 KB: sharp at every size they're shown. */
const AVATAR = { aspect: 1, maxWidth: 512, maxBytes: 200 * 1024, minWidth: 128 }

/** Your name and picture, as bandmates and people you share setlists with see them. */
export function ProfilePage() {
  const user = useAuthStore((s) => s.user)
  if (!user) return null
  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow="Your account" title="Profile" description="How bandmates and people you share setlists with see you." />
      <div className="space-y-6">
        <PhotoCard name={user.displayName} url={user.avatarUrl} />
        <NameCard current={user.displayName} email={user.email} />
      </div>
    </div>
  )
}

const card = 'rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6'

function PhotoCard({ name, url }: { name: string; url: string | null }) {
  const upload = useSetAvatar()
  const remove = useRemoveAvatar()
  const confirm = useConfirm()
  const input = useRef<HTMLInputElement>(null)
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)
  const busy = preparing || upload.isPending || remove.isPending
  const error = prepareError ?? (upload.error ? errorMessage(upload.error) : remove.error ? errorMessage(remove.error) : null)

  async function onFile(file: File | undefined) {
    if (!file) return
    setPrepareError(null)
    upload.reset()
    setPreparing(true)
    try {
      const { blob } = await prepareImage(file, AVATAR)
      upload.mutate(blob)
    } catch (e) {
      setPrepareError(e instanceof Error ? e.message : 'That image couldn’t be used.')
    } finally {
      setPreparing(false)
      // The same file can be picked again after an error.
      if (input.current) input.current.value = ''
    }
  }

  return (
    <section className={card} aria-labelledby="photo-heading">
      <h2 id="photo-heading" className="mb-4 text-lg font-medium">
        Photo
      </h2>
      <div className="flex flex-wrap items-center gap-5">
        <div className={busy ? 'animate-pulse' : ''}>
          <Avatar name={name} url={url} size={88} />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<ImageIcon size={16} />} disabled={busy} onClick={() => input.current?.click()}>
              {preparing || upload.isPending ? 'Uploading…' : url ? 'Change photo' : 'Upload photo'}
            </Button>
            {url && (
              <Button
                size="sm"
                variant="outline"
                icon={<TrashIcon size={16} />}
                disabled={busy}
                onClick={async () => {
                  if (await confirm({ title: 'Remove your photo?', description: 'Your initials show in its place.', confirmLabel: 'Remove photo' })) remove.mutate()
                }}
              >
                Remove
              </Button>
            )}
          </div>
          <p className="text-sm text-white/50">JPEG, PNG, WebP, GIF or AVIF. It’s cropped to a square.</p>
        </div>
        <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" aria-label="Choose a photo" onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      {error && <Alert className="mt-4">{error}</Alert>}
    </section>
  )
}

function NameCard({ current, email }: { current: string; email: string }) {
  const update = useUpdateProfile()
  const [name, setName] = useState(current)
  const [saved, setSaved] = useState(false)
  const trimmed = name.trim()
  const changed = trimmed !== current

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!trimmed || !changed) return
    update.mutate({ displayName: trimmed }, { onSuccess: () => setSaved(true) })
  }

  return (
    <form className={card} onSubmit={submit} aria-labelledby="details-heading">
      <h2 id="details-heading" className="mb-4 text-lg font-medium">
        Details
      </h2>
      <div className="space-y-4">
        <TextField
          label="Display name"
          value={name}
          maxLength={100}
          autoComplete="name"
          onChange={(e) => {
            setName(e.target.value)
            setSaved(false)
          }}
          error={!trimmed ? 'Display name is required' : fieldError(update.error, 'displayName')}
        />
        <TextField label="Email" value={email} readOnly disabled hint="Your sign-in email. It can’t be changed here yet." />
      </div>
      {update.error && !fieldError(update.error, 'displayName') && <Alert className="mt-4">{errorMessage(update.error)}</Alert>}
      <div className="mt-5 flex items-center gap-3">
        <Button type="submit" disabled={!trimmed || !changed || update.isPending}>
          {update.isPending ? 'Saving…' : 'Save'}
        </Button>
        {saved && !changed && (
          <span className="text-sm text-white/60" role="status">
            Saved
          </span>
        )}
      </div>
    </form>
  )
}
