import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, buttonClasses, Dialog, TextArea, TextField } from '@setlist/design-system'
import {
  useDeleteWriter,
  useRemoveWriterPhoto,
  useSetWriterPhoto,
  useUpdateWriter,
  type WriterDetails,
  type WriterInput,
  writerPath,
  writerQueryOptions,
} from '../api/writers'
import { PageHeader } from '../components/AppShell'
import { AuthorAbout, AuthorSongs } from '../components/AuthorDetails'
import { EditIcon, MergeIcon, TrashIcon, VerifyIcon } from '../components/icons'
import { PhotoField } from '../components/PhotoField'
import { BackLink, PageError, PageLoading } from '../components/QueryStates'
import { MergeAuthorDialog } from '../components/MergeAuthorDialog'
import { VerifiedMark } from '../components/VerifiedMark'
import { WriterAvatar } from '../components/WriterAvatar'
import { authorFacts } from '../lib/author'
import { errorMessage, fieldError, formError } from '../lib/errors'
import { useConfirm } from '../lib/use-confirm'

/** Admin: a song author's photo, details and catalog songs. */
export function AdminAuthorPage() {
  const { writerId = '' } = useParams()
  const writer = useQuery(writerQueryOptions(writerId))
  const upload = useSetWriterPhoto(writerId)
  const remove = useRemoveWriterPhoto(writerId)
  const update = useUpdateWriter(writerId)
  const del = useDeleteWriter()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [merging, setMerging] = useState(false)

  if (writer.isPending) return <PageLoading />
  if (writer.isError) return <PageError error={writer.error} retry={() => writer.refetch()} notFoundLabel="author" />
  const w = writer.data

  async function onDelete() {
    const ok = await confirm({ title: `Delete ${w.name}?`, description: 'No song credits them. This can’t be undone.', confirmLabel: 'Delete author' })
    if (ok) del.mutate(w.id, { onSuccess: () => navigate('/admin/catalog/authors', { replace: true }) })
  }

  return (
    <>
      <BackLink to="/admin/catalog">Catalog</BackLink>
      <PageHeader
        eyebrow="Author"
        title={
          <>
            {w.name} {w.verified && <VerifiedMark size={26} />}
          </>
        }
        description={authorFacts(w)}
        actions={
          <>
            <Button variant="outline" icon={<EditIcon />} onClick={() => setEditing(true)}>
              Edit details
            </Button>
            <Button variant="outline" icon={<VerifyIcon />} disabled={update.isPending} onClick={() => update.mutate({ verified: !w.verified })}>
              {w.verified ? 'Remove verified' : 'Verify'}
            </Button>
            <Button variant="outline" icon={<MergeIcon />} onClick={() => setMerging(true)}>
              Merge
            </Button>
            {w.creditCount === 0 && (
              <Button variant="outline" icon={<TrashIcon />} disabled={del.isPending} onClick={() => void onDelete()}>
                Delete
              </Button>
            )}
            <Link to="/admin/catalog/authors" className={buttonClasses({ variant: 'outline' })}>
              All authors
            </Link>
          </>
        }
      />

      {(update.error ?? del.error) && <Alert className="mb-6">{errorMessage(update.error ?? del.error)}</Alert>}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6" aria-labelledby="photo-heading">
            <h2 id="photo-heading" className="mb-4 text-lg font-medium">
              Photo
            </h2>
            <PhotoField
              preview={<WriterAvatar writers={[w]} size="lg" />}
              hasPhoto={!!w.photoUrl && !w.photoFromProfile}
              upload={upload}
              remove={remove}
              confirmRemove={{ title: `Remove the photo of ${w.name}?`, description: 'Their initials show in its place.' }}
            />
          </section>

          <AuthorAbout
            writer={w}
            empty={
              <>
                Nothing here yet.{' '}
                <button type="button" className="text-violet hover:underline" onClick={() => setEditing(true)}>
                  Add a bio
                </button>
              </>
            }
          />
        </div>

        <AuthorSongs songs={w.songs} linked />
      </div>

      {merging && <MergeAuthorDialog writer={w} onClose={() => setMerging(false)} onMerged={(id) => navigate(writerPath(id), { replace: true })} />}
      {editing && <AuthorFormDialog writer={w} onClose={() => setEditing(false)} />}
    </>
  )
}

type Draft = Record<keyof WriterInput, string>
const FIELDS = ['name', 'bornYear', 'diedYear', 'origin', 'websiteUrl', 'bio']

function AuthorFormDialog({ writer, onClose }: { writer: WriterDetails; onClose: () => void }) {
  const update = useUpdateWriter(writer.id)
  const [draft, setDraft] = useState<Draft>({
    name: writer.name,
    bornYear: writer.bornYear?.toString() ?? '',
    diedYear: writer.diedYear?.toString() ?? '',
    origin: writer.origin ?? '',
    websiteUrl: writer.websiteUrl ?? '',
    bio: writer.bio ?? '',
  })
  const [localErrors, setLocalErrors] = useState<Partial<Draft>>({})
  const set = (field: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [field]: e.target.value }))
  const err = (field: keyof Draft) => localErrors[field] ?? fieldError(update.error, field)

  function submit(e: FormEvent) {
    e.preventDefault()
    const errors: Partial<Draft> = {}
    const year = (field: 'bornYear' | 'diedYear') => {
      if (!draft[field].trim()) return null
      const n = Number(draft[field])
      if (!Number.isInteger(n)) errors[field] = 'Use a year, e.g. 1725'
      return n
    }
    if (!draft.name.trim()) errors.name = 'Name is required'
    const input: WriterInput = {
      name: draft.name.trim(),
      bornYear: year('bornYear'),
      diedYear: year('diedYear'),
      origin: draft.origin.trim() || null,
      websiteUrl: draft.websiteUrl.trim() || null,
      bio: draft.bio.trim() || null,
    }
    setLocalErrors(errors)
    if (!Object.keys(errors).length) update.mutate(input, { onSuccess: onClose })
  }

  const topError = formError(update.error, FIELDS)
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Edit author"
      description="Authors are shared: a new name shows on every song that credits them, in everyone’s libraries too."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="author-form" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="author-form" onSubmit={submit} noValidate className="grid grid-cols-2 gap-4">
        {topError && <Alert className="col-span-2">{topError}</Alert>}
        <TextField className="col-span-2" label="Name" value={draft.name} onChange={set('name')} error={err('name')} maxLength={200} required autoFocus />
        <TextField label="Born" inputMode="numeric" placeholder="1725" value={draft.bornYear} onChange={set('bornYear')} error={err('bornYear')} />
        <TextField label="Died" inputMode="numeric" placeholder="1807" value={draft.diedYear} onChange={set('diedYear')} error={err('diedYear')} />
        <TextField className="col-span-2" label="From" placeholder="Town, region or country" value={draft.origin} onChange={set('origin')} error={err('origin')} maxLength={200} />
        <TextField className="col-span-2" label="Website" type="url" placeholder="https://…" value={draft.websiteUrl} onChange={set('websiteUrl')} error={err('websiteUrl')} />
        <TextArea className="col-span-2" label="Bio" rows={7} value={draft.bio} onChange={set('bio')} error={err('bio')} maxLength={5000} />
      </form>
    </Dialog>
  )
}
