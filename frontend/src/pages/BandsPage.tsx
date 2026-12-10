import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Dialog, TextField } from '@setlist/design-system'
import { bandsQueryOptions, useCreateBand } from '../api/bands'
import { PageHeader } from '../components/AppShell'
import { PlusIcon, UsersIcon } from '../components/icons'
import { EmptyState, PageError, PageLoading } from '../components/QueryStates'
import { errorMessage, fieldError } from '../lib/errors'

export function BandsPage() {
  const bands = useQuery(bandsQueryOptions)
  const [creating, setCreating] = useState(false)

  return (
    <>
      <PageHeader
        title="Bands"
        description="Everyone in a band shares its songs and setlists."
        actions={<Button icon={<PlusIcon />} onClick={() => setCreating(true)}>New band</Button>}
      />
      {bands.isPending ? (
        <PageLoading />
      ) : bands.isError ? (
        <PageError error={bands.error} retry={() => bands.refetch()} />
      ) : bands.data.length === 0 ? (
        <EmptyState
          icon={<UsersIcon size={24} />}
          title="No bands yet"
          description="Playing solo works without one. Create a band to share a song library and setlists with the people you play with."
          action={<Button icon={<PlusIcon />} onClick={() => setCreating(true)}>Create a band</Button>}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bands.data.map((band) => (
            <li key={band.id}>
              <Link
                to={`/bands/${band.id}`}
                className="flex h-full flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-6 transition hover:border-white/25 hover:bg-white/[0.07]"
              >
                <div className="mb-6 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-violet to-ember text-lg font-semibold">
                  {band.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="text-lg font-medium">{band.name}</div>
                <div className="mt-2 flex items-center gap-2 text-sm text-white/60">
                  {band.memberCount} {band.memberCount === 1 ? 'member' : 'members'}
                  <Badge tone={band.myRole === 'member' ? 'neutral' : 'gold'}>{band.myRole}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {creating && <CreateBandDialog onClose={() => setCreating(false)} />}
    </>
  )
}

function CreateBandDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const create = useCreateBand()
  const navigate = useNavigate()

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate({ name: name.trim() }, { onSuccess: (band) => navigate(`/bands/${band.id}`) })
  }

  const error = fieldError(create.error, 'name') ?? (create.error ? errorMessage(create.error) : undefined)
  return (
    <Dialog
      open
      onClose={onClose}
      title="New band"
      description="You’ll be its owner. Add members by the email they use on Setlist."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="band-form" disabled={!name.trim() || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create band'}
          </Button>
        </>
      }
    >
      <form id="band-form" onSubmit={submit}>
        <TextField label="Band name" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus maxLength={100} />
      </form>
    </Dialog>
  )
}
