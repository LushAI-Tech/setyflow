import { type FormEvent, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, TextField } from '@setlist/design-system'
import { useRemoveAvatar, useSetAvatar, useUpdateProfile } from '../api/profile'
import { meQueryOptions, useSendVerificationEmail } from '../api/auth'
import { PageHeader } from '../components/AppShell'
import { CheckIcon } from '../components/icons'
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
        <NameCard current={user.displayName} email={user.email} emailVerified={user.emailVerified} />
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

/** Whether the email is verified, or a button that sends the link to verify it. */
function EmailVerification({ email, verified }: { email: string; verified: boolean }) {
  const send = useSendVerificationEmail()
  // Coming back from opening the link in another tab: show the result at once.
  useQuery({ ...meQueryOptions, refetchOnWindowFocus: send.isSuccess ? 'always' : true })
  if (verified) {
    return (
      <p className="mt-3 flex items-center gap-2 text-sm text-white/80">
        <CheckIcon size={16} className="text-violet" /> Verified
      </p>
    )
  }
  return (
    <div className="mt-3">
      <p className="mb-3 text-sm text-white/70">Please verify your email, so we know it’s really yours.</p>
      {/* type="button": it's inside the details form. */}
      <Button type="button" variant="outline" size="sm" disabled={send.isPending} onClick={() => send.mutate()}>
        {send.isPending ? 'Sending…' : send.isSuccess ? 'Send again' : 'Verify email'}
      </Button>
      {send.isSuccess && (
        <p className="mt-3 text-sm wrap-anywhere text-white/70" role="status">
          We sent a link to {email}. Open it within 24 hours to verify your email. If it isn’t there, check your spam folder.
        </p>
      )}
      {send.error && <Alert className="mt-3">{errorMessage(send.error)}</Alert>}
    </div>
  )
}

function NameCard({ current, email, emailVerified }: { current: string; email: string; emailVerified: boolean }) {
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
        <div>
          <TextField label="Email" value={email} readOnly disabled hint="Your sign-in email. It can’t be changed here yet." />
          <EmailVerification email={email} verified={emailVerified} />
        </div>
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
