import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, buttonClasses } from '@setlist/design-system'
import { songQueryOptions, songThemeLabel, useDeleteSong, useUpdateSong } from '../api/songs'
import { PageHeader } from '../components/AppShell'
import { ChordChart, TransposeControl } from '../components/ChordChart'
import { ArchiveIcon, CopyIcon, EditIcon, TrashIcon, UndoIcon } from '../components/icons'
import { BackLink, PageError, PageLoading } from '../components/QueryStates'
import { errorMessage } from '../lib/errors'
import { SongFormDialog } from '../components/SongFormDialog'
import { ApiError } from '../lib/api'
import { formatDuration } from '../lib/music'
import { Credits } from '../components/Credits'
import { CopySongDialog } from '../components/CopySongDialog'
import { useConfirm } from '../lib/use-confirm'

export function SongPage() {
  const { songId = '' } = useParams()
  const song = useQuery(songQueryOptions(songId))
  const [editing, setEditing] = useState(false)
  const [copying, setCopying] = useState(false)
  const [viewKey, setViewKey] = useState<string | null>(null)
  const update = useUpdateSong()
  const remove = useDeleteSong()
  const confirm = useConfirm()
  const navigate = useNavigate()

  if (song.isPending) return <PageLoading />
  if (song.isError) return <PageError error={song.error} retry={() => song.refetch()} notFoundLabel="song" />
  const s = song.data
  const libraryLink = `/my-songs?band=${s.bandId ?? 'personal'}`
  const inUse = remove.error instanceof ApiError && remove.error.status === 409

  const facts: [string, string | number | null][] = [
    ['Key', s.key],
    ['BPM', s.bpm],
    ['Time', s.timeSignature],
    ['Length', s.durationSec != null ? formatDuration(s.durationSec) : null],
    ['Capo', s.capo],
    ['Tuning', s.tuning],
  ]

  return (
    <>
      <BackLink to={libraryLink}>My Songs</BackLink>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {s.title}
            {s.theme && <Badge tone="gold">{songThemeLabel(s.theme)}</Badge>}
            {s.archivedAt && <Badge>Archived</Badge>}
          </span>
        }
        description={
          s.artist || s.writers.length ? (
            <>
              {s.artist && <span>Performed by {s.artist}</span>}
              <Credits writers={s.writers} libraryBandId={s.bandId} className="mt-1 text-base" />
            </>
          ) : undefined
        }
        actions={
          <>
            <Button variant="outline" icon={<EditIcon />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button variant="outline" icon={<CopyIcon />} onClick={() => setCopying(true)}>
              Copy to…
            </Button>
            <Button
              variant="outline"
              icon={s.archivedAt ? <UndoIcon /> : <ArchiveIcon />}
              disabled={update.isPending}
              onClick={() => update.mutate({ id: s.id, archived: !s.archivedAt })}
            >
              {s.archivedAt ? 'Restore' : 'Archive'}
            </Button>
            <Button
              variant="outline"
              icon={<TrashIcon />}
              disabled={remove.isPending}
              onClick={async () => {
                if (await confirm({ title: `Delete “${s.title}”?`, description: 'This can’t be undone.', confirmLabel: 'Delete song' })) {
                  remove.mutate(s.id, { onSuccess: () => navigate(libraryLink, { replace: true }) })
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      />

      {remove.error && (
        <Alert className="mb-6">
          {inUse ? (
            <>
              This song is in a setlist, so it can’t be deleted.{' '}
              {!s.archivedAt && (
                <button type="button" className="font-medium underline" onClick={() => update.mutate({ id: s.id, archived: true })}>
                  Archive it instead
                </button>
              )}
            </>
          ) : (
            errorMessage(remove.error)
          )}
        </Alert>
      )}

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
            <div className="flex flex-wrap items-center gap-2">
              {s.chart && s.key && <TransposeControl baseKey={s.key} value={viewKey ?? s.key} onChange={setViewKey} />}
              <Link to={`/my-songs/${s.id}/chart`} className={buttonClasses({ variant: 'outline', size: 'sm' })}>
                <EditIcon size={16} /> Edit in Chart Editor
              </Link>
            </div>
          </div>
          {s.chart ? (
            <ChordChart source={s.chart} fromKey={s.key} toKey={viewKey ?? s.key} />
          ) : (
            <p className="text-white/60">
              No chart yet.{' '}
              <Link to={`/my-songs/${s.id}/chart`} className="text-violet hover:underline">
                Write it in the Chart Editor
              </Link>{' '}
              or{' '}
              <button type="button" className="text-violet hover:underline" onClick={() => setEditing(true)}>
                paste it as text
              </button>
            </p>
          )}
          {s.chart && !s.key && <p className="mt-4 text-sm text-white/50">Set the song’s key to transpose this chart.</p>}
        </section>

        <aside className="space-y-6 text-sm">
          {s.tags.length > 0 && (
            <div>
              <h3 className="mb-2 text-white/55">Tags</h3>
              <div className="flex flex-wrap gap-2">
                {s.tags.map((t) => (
                  <Badge key={t} tone="violet">{t}</Badge>
                ))}
              </div>
            </div>
          )}
          {s.referenceUrl && (
            <div>
              <h3 className="mb-2 text-white/55">Reference</h3>
              <a href={s.referenceUrl} target="_blank" rel="noreferrer noopener" className="break-all text-violet hover:underline">
                {s.referenceUrl}
              </a>
            </div>
          )}
          {s.notes && (
            <div>
              <h3 className="mb-2 text-white/55">Notes</h3>
              <p className="whitespace-pre-wrap text-white/85">{s.notes}</p>
            </div>
          )}
        </aside>
      </div>

      {editing && <SongFormDialog song={s} onClose={() => setEditing(false)} />}
      {copying && <CopySongDialog song={s} onClose={() => setCopying(false)} />}
    </>
  )
}
