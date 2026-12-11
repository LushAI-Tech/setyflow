import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button } from '@setlist/design-system'
import { type BandSummary, bandsQueryOptions, bandThemeLabel } from '../api/bands'
import { PageHeader } from '../components/AppShell'
import { CreateBandDialog } from '../components/CreateBandDialog'
import { PlusIcon, UsersIcon } from '../components/icons'
import { EmptyState, PageError, PageLoading } from '../components/QueryStates'

export function BandsPage() {
  const bands = useQuery(bandsQueryOptions)
  const [creating, setCreating] = useState(false)

  return (
    <>
      <PageHeader
        title="My Bands"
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
              <BandCard band={band} />
            </li>
          ))}
        </ul>
      )}
      {creating && <CreateBandDialog onClose={() => setCreating(false)} />}
    </>
  )
}

/**
 * A band in the list. With a cover image, the image fills the card and the
 * text sits on a dark frosted panel, readable on any picture; without one, the
 * band's initial stands in.
 */
function BandCard({ band }: { band: BandSummary }) {
  const details = (
    <>
      <div className="text-lg font-medium">{band.name}</div>
      <div className={['mt-2 flex flex-wrap items-center gap-2 text-sm', band.coverImageUrl ? 'text-white/85' : 'text-white/60'].join(' ')}>
        {band.memberCount} {band.memberCount === 1 ? 'member' : 'members'}
        <Badge tone={band.myRole === 'member' ? 'neutral' : 'gold'}>{band.myRole}</Badge>
        <Badge tone="violet">{bandThemeLabel(band.theme)}</Badge>
      </div>
    </>
  )

  if (!band.coverImageUrl) {
    return (
      <Link
        to={`/my-bands/${band.id}`}
        className="flex h-full flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-6 transition hover:border-white/25 hover:bg-white/[0.07]"
      >
        <div className="mb-6 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-violet to-ember text-lg font-semibold">
          {band.name.slice(0, 1).toUpperCase()}
        </div>
        {details}
      </Link>
    )
  }

  return (
    <Link
      to={`/my-bands/${band.id}`}
      className="group relative isolate flex aspect-video h-full min-h-44 flex-col justify-end overflow-hidden rounded-3xl border border-white/10 p-3 transition hover:border-white/30"
    >
      {/* Decorative: the band's name is in the text below. */}
      <img
        src={band.coverImageUrl}
        alt=""
        loading="lazy"
        className="absolute inset-0 -z-10 size-full object-cover transition duration-500 group-hover:scale-105"
      />
      {/* Darkens the bottom a little, so the panel's edge never meets a bright patch head-on. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-black/60 to-transparent" />
      <div className="rounded-2xl border border-white/10 bg-black/45 px-4 py-3 shadow-lg backdrop-blur-md [text-shadow:0_1px_2px_rgb(0_0_0/0.5)]">
        {details}
      </div>
    </Link>
  )
}
