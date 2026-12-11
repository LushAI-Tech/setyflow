import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, buttonClasses } from '@setlist/design-system'
import { adminCatalogSongQueryOptions, type CatalogStatus, useDeleteCatalogSong, useUpdateCatalogSong } from '../api/catalog'
import { songThemeLabel } from '../api/songs'
import { PageHeader } from '../components/AppShell'
import { CatalogSongFormDialog } from '../components/CatalogSongFormDialog'
import { ChordChart, TransposeControl } from '../components/ChordChart'
import { Credits } from '../components/Credits'
import { CheckIcon, EditIcon, TrashIcon, UndoIcon, XIcon } from '../components/icons'
import { BackLink, PageError, PageLoading } from '../components/QueryStates'
import { errorMessage } from '../lib/errors'
import { formatDuration } from '../lib/music'
import { useConfirm } from '../lib/use-confirm'

const STATUS: Record<CatalogStatus, { label: string; tone: 'green' | 'gold' | 'neutral' }> = {
  published: { label: 'Published', tone: 'green' },
  draft: { label: 'To review', tone: 'gold' },
  rejected: { label: 'Rejected', tone: 'neutral' },
}

/** A catalog song for admins: its details and chart, like a library song's page. */
export function AdminCatalogSongPage() {
  const { catalogSongId = '' } = useParams()
  const song = useQuery(adminCatalogSongQueryOptions(catalogSongId))
  const update = useUpdateCatalogSong()
  const remove = useDeleteCatalogSong()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [viewKey, setViewKey] = useState<string | null>(null)

  if (song.isPending) return <PageLoading />
  if (song.isError) return <PageError error={song.error} retry={() => song.refetch()} notFoundLabel="catalog song" />
  const s = song.data
  const busy = update.isPending || remove.isPending
  const chartLink = `/admin/catalog/${s.id}/chart`
  const setStatus = (status: CatalogStatus) => update.mutate({ id: s.id, status })

  const facts: [string, string | number | null][] = [
    ['Key', s.key],
    ['BPM', s.bpm],
    ['Time', s.timeSignature],
    ['Length', s.durationSec != null ? formatDuration(s.durationSec) : null],
    ['Year', s.year],
    ['Source', s.source === 'import' ? 'Imported' : 'Added by admin'],
  ]

  return (
    <>
      <BackLink to="/admin/catalog">Catalog</BackLink>
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2 normal-case tracking-normal">
            <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>
            {s.publicDomain && <Badge tone="violet">Public domain</Badge>}
            {s.theme && <Badge tone="gold">{songThemeLabel(s.theme)}</Badge>}
          </span>
        }
        title={s.title}
        description={
          s.originalArtist || s.writers.length ? (
            <>
              {s.originalArtist && <span>Originally by {s.originalArtist}</span>}
              <Credits writers={s.writers} className="mt-1 text-base" />
            </>
          ) : undefined
        }
        actions={
          <>
            <Button variant="outline" icon={<EditIcon />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            {s.status === 'draft' && (
              <>
                <Button icon={<CheckIcon />} disabled={busy} onClick={() => setStatus('published')}>
                  Publish
                </Button>
                <Button variant="outline" icon={<XIcon />} disabled={busy} onClick={() => setStatus('rejected')}>
                  Reject
                </Button>
              </>
            )}
            {s.status !== 'draft' && (
              <Button variant="outline" icon={<UndoIcon />} disabled={busy} onClick={() => setStatus('draft')}>
                {s.status === 'published' ? 'Unpublish' : 'Back to review'}
              </Button>
            )}
            <Button
              variant="outline"
              icon={<TrashIcon />}
              disabled={busy}
              onClick={async () => {
                const ok = await confirm({
                  title: `Delete “${s.title}” from the catalog?`,
                  description: 'Songs already in people’s libraries keep their copy.',
                  confirmLabel: 'Delete from catalog',
                })
                if (ok) remove.mutate(s.id, { onSuccess: () => navigate('/admin/catalog', { replace: true }) })
              }}
            >
              Delete
            </Button>
          </>
        }
      />

      {(update.error ?? remove.error) && <Alert className="mb-6">{errorMessage(update.error ?? remove.error)}</Alert>}
      {s.reviewNote && <Alert className="mb-6">Review note: {s.reviewNote}</Alert>}

      <dl className="mb-8 grid grid-cols-3 gap-3 sm:grid-cols-6">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <dt className="text-[11px] tracking-wider text-white/50 uppercase">{label}</dt>
            <dd className={['mt-1 text-lg tabular-nums', value == null ? 'text-white/30' : ''].join(' ')}>{value ?? '–'}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
        <section className="min-w-0 rounded-3xl border border-white/10 bg-black/15 p-5 sm:p-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-medium">Chart</h2>
            {s.publicDomain && (
              <div className="flex flex-wrap items-center gap-2">
                {s.chart && s.key && <TransposeControl baseKey={s.key} value={viewKey ?? s.key} onChange={setViewKey} />}
                <Link to={chartLink} className={buttonClasses({ variant: 'outline', size: 'sm' })}>
                  <EditIcon size={16} /> Edit in Chart Editor
                </Link>
              </div>
            )}
          </div>
          {!s.publicDomain ? (
            // The catalog only carries words and chords that are out of copyright.
            <p className="text-white/60">
              Only public-domain songs carry lyrics and chords in the catalog.{' '}
              <button type="button" className="text-violet hover:underline" onClick={() => setEditing(true)}>
                Mark it public domain
              </button>{' '}
              to add a chart.
            </p>
          ) : s.chart ? (
            <ChordChart source={s.chart} fromKey={s.key} toKey={viewKey ?? s.key} />
          ) : (
            <p className="text-white/60">
              No chart yet.{' '}
              <Link to={chartLink} className="text-violet hover:underline">
                Write it in the Chart Editor
              </Link>{' '}
              or{' '}
              <button type="button" className="text-violet hover:underline" onClick={() => setEditing(true)}>
                paste it as text
              </button>
            </p>
          )}
          {s.publicDomain && s.chart && !s.key && <p className="mt-4 text-sm text-white/50">Set the song’s key to transpose this chart.</p>}
        </section>

        <aside className="space-y-6 text-sm">
          {s.referenceUrl && (
            <div>
              <h3 className="mb-2 text-white/55">Reference</h3>
              <a href={s.referenceUrl} target="_blank" rel="noreferrer noopener" className="break-all text-violet hover:underline">
                {s.referenceUrl}
              </a>
            </div>
          )}
          {s.musicbrainzId && (
            <div>
              <h3 className="mb-2 text-white/55">MusicBrainz</h3>
              <a href={`https://musicbrainz.org/work/${s.musicbrainzId}`} target="_blank" rel="noreferrer noopener" className="break-all text-violet hover:underline">
                {s.musicbrainzId}
              </a>
            </div>
          )}
          <div>
            <h3 className="mb-2 text-white/55">Added</h3>
            <p className="text-white/80">{new Date(s.createdAt).toLocaleDateString()}</p>
          </div>
        </aside>
      </div>

      {editing && <CatalogSongFormDialog song={s} onClose={() => setEditing(false)} />}
    </>
  )
}
