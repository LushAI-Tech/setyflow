import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Dialog, TextField } from '@setlist/design-system'
import { bandsQueryOptions } from '../api/bands'
import { type SetlistSummary, setlistsQueryOptions, useCreateSetlist } from '../api/setlists'
import { PageHeader } from '../components/AppShell'
import { CreateBandDialog } from '../components/CreateBandDialog'
import { ListIcon, PlusIcon } from '../components/icons'
import { OwnerPicker } from '../components/OwnerPicker'
import { EmptyState, PageError, PageLoading } from '../components/QueryStates'
import { fieldError, formError } from '../lib/errors'
import { formatEventDate, statusTone, todayIso } from '../lib/setlist-format'
import { useAuthStore } from '../stores/auth-store'

/** Home: every setlist I can open, upcoming first. */
export function SetlistsPage() {
  const user = useAuthStore((s) => s.user)
  const setlists = useQuery(setlistsQueryOptions)
  const [creating, setCreating] = useState(false)

  const today = todayIso()
  const upcoming: SetlistSummary[] = []
  const past: SetlistSummary[] = []
  for (const s of setlists.data ?? []) {
    const isPast = s.status === 'performed' || (s.eventDate !== null && s.eventDate < today)
    ;(isPast ? past : upcoming).push(s)
  }
  // Soonest show first; undated drafts after dated shows.
  upcoming.sort((a, b) => (a.eventDate ?? '9999').localeCompare(b.eventDate ?? '9999'))

  return (
    <>
      <PageHeader
        eyebrow={`Hi, ${user?.displayName ?? 'there'}`}
        title="Setlists"
        actions={<Button icon={<PlusIcon />} onClick={() => setCreating(true)}>New setlist</Button>}
      />
      {setlists.isPending ? (
        <PageLoading />
      ) : setlists.isError ? (
        <PageError error={setlists.error} retry={() => setlists.refetch()} />
      ) : setlists.data.length === 0 ? (
        <EmptyState
          icon={<ListIcon size={24} />}
          title="Plan your first show"
          description="A setlist holds the running order: songs, breaks, set changes and the encore, with the key and tempo for each."
          action={<Button icon={<PlusIcon />} onClick={() => setCreating(true)}>New setlist</Button>}
        />
      ) : (
        <div className="space-y-10">
          <SetlistGroup title="Upcoming & drafts" setlists={upcoming} empty="Nothing planned. Time to book a gig?" />
          {past.length > 0 && <SetlistGroup title="Past shows" setlists={past} />}
        </div>
      )}
      {creating && <CreateSetlistDialog onClose={() => setCreating(false)} />}
    </>
  )
}

function SetlistGroup({ title, setlists, empty }: { title: string; setlists: SetlistSummary[]; empty?: string }) {
  return (
    <section>
      <h2 className="mb-4 text-sm font-medium tracking-[0.2em] text-white/55 uppercase">{title}</h2>
      {setlists.length === 0 ? (
        <p className="text-white/55">{empty}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {setlists.map((s) => (
            <li key={s.id}>
              <SetlistCard setlist={s} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SetlistCard({ setlist: s }: { setlist: SetlistSummary }) {
  const date = s.eventDate ? formatEventDate(s.eventDate) : null
  return (
    <Link
      to={`/setlists/${s.id}`}
      className="group flex h-full flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/25 hover:bg-white/[0.07]"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        {date ? (
          <div className="rounded-2xl bg-white/10 px-3 py-2 text-center leading-tight">
            <div className="text-[11px] font-medium tracking-wider text-ember uppercase">{date.month}</div>
            <div className="text-xl font-semibold tabular-nums">{date.day}</div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/20 px-3 py-2 text-xs text-white/50">No date</div>
        )}
        <Badge tone={statusTone[s.status]}>{s.status}</Badge>
      </div>
      <div className="text-lg leading-snug font-medium">{s.name}</div>
      {s.venue && <div className="mt-1 text-sm text-white/60">{s.venue}</div>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5 text-sm text-white/55">
        <span>
          {s.itemCount} {s.itemCount === 1 ? 'item' : 'items'}
        </span>
        {s.bandName && <Badge tone="violet">{s.bandName}</Badge>}
        {s.source === 'shared' && <Badge tone="gold">Shared · {s.myRole}</Badge>}
      </div>
    </Link>
  )
}

function CreateSetlistDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [bandId, setBandId] = useState<string | null>(null)
  const [eventDate, setEventDate] = useState('')
  const [dateMissing, setDateMissing] = useState(false)
  const [venue, setVenue] = useState('')
  const create = useCreateSetlist()
  const navigate = useNavigate()
  const bands = useQuery(bandsQueryOptions)
  const [creatingBand, setCreatingBand] = useState(false)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!eventDate) return setDateMissing(true)
    create.mutate(
      {
        name: name.trim(),
        ...(bandId ? { bandId } : {}),
        eventDate,
        ...(venue.trim() ? { venue: venue.trim() } : {}),
      },
      { onSuccess: (setlist) => navigate(`/setlists/${setlist.id}`) },
    )
  }

  const topError = formError(create.error, ['name', 'eventDate', 'venue'])
  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title="New setlist"
        footer={
          <>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" form="setlist-form" disabled={!name.trim() || create.isPending}>
              {create.isPending ? 'Creating…' : 'Create setlist'}
            </Button>
          </>
        }
      >
        <form id="setlist-form" onSubmit={submit} noValidate className="space-y-4">
          {topError && <Alert>{topError}</Alert>}
          <TextField label="Name" placeholder="Friday at The Blue Lantern" value={name} onChange={(e) => setName(e.target.value)} error={fieldError(create.error, 'name')} autoFocus maxLength={200} required />
          {bands.data?.length ? (
            <>
              <OwnerPicker bands={bands.data} value={bandId} onChange={setBandId} />
              <p className="-mt-2 text-sm text-white/55">
                {bandId ? 'Every band member can open and edit it.' : 'Only you, unless you share it.'} Songs come from the same library.
              </p>
            </>
          ) : bands.isSuccess ? (
            // No bands yet: there's nothing to choose, so say whose it is and how to play with others.
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm">
              <p>
                <span className="text-white/55">Belongs to</span> <span className="font-medium">you (personal)</span>
              </p>
              <p className="mt-1 text-white/55">
                Only you, unless you share it. Playing with others?{' '}
                <button type="button" onClick={() => setCreatingBand(true)} className="font-medium text-violet hover:underline">
                  Create a band
                </button>
                , and everyone in it can open and edit its setlists.
              </p>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Date"
              type="date"
              value={eventDate}
              onChange={(e) => {
                setEventDate(e.target.value)
                setDateMissing(false)
              }}
              error={dateMissing ? 'Pick a date' : fieldError(create.error, 'eventDate')}
              className="[color-scheme:dark]"
              required
            />
            <TextField label="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} error={fieldError(create.error, 'venue')} maxLength={200} />
          </div>
        </form>
      </Dialog>
      {creatingBand && <CreateBandDialog onClose={() => setCreatingBand(false)} onCreated={(band) => setBandId(band.id)} />}
    </>
  )
}
