import { type FormEvent, useState } from 'react'
import { Alert, Button, TextField } from '@setlist/design-system'
import { useRemoveAvatar, useSetAvatar, useUpdateProfile } from '../api/profile'
import { PageHeader } from '../components/AppShell'
import { PhotoField } from '../components/PhotoField'
import { Avatar } from '../components/UserMenu'
import { errorMessage, fieldError } from '../lib/errors'
import { useAuthStore } from '../stores/auth-store'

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
  return (
    <section className={card} aria-labelledby="photo-heading">
      <h2 id="photo-heading" className="mb-4 text-lg font-medium">
        Photo
      </h2>
      <PhotoField
        preview={<Avatar name={name} url={url} size={88} />}
        hasPhoto={!!url}
        upload={useSetAvatar()}
        remove={useRemoveAvatar()}
        confirmRemove={{ title: 'Remove your photo?', description: 'Your initials show in its place.' }}
      />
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
