import { Fragment, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, fieldClasses, IconButton } from '@setlist/design-system'
import { bandsQueryOptions } from '../api/bands'
import {
  ALL_LIBRARIES,
  type ArchivedFilter,
  type Song,
  songsPagesQueryOptions,
  songThemeLabel,
  useCopySong,
  useDeleteSong,
  useSyncSongFromCatalog,
  useUpdateSong,
} from '../api/songs'
import { PageHeader } from '../components/AppShell'
import { type MenuAction, MoreMenu } from '../components/MoreMenu'
import { ArchiveIcon, CopyIcon, EditIcon, GripIcon, MusicIcon, PlusIcon, SearchIcon, TrashIcon, SyncIcon, UndoIcon } from '../components/icons'
import { CopySongDialog } from '../components/CopySongDialog'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { useDebouncedValue } from '../lib/use-debounced-value'
import { LoadMore } from '../components/LoadMore'
import { LibraryTiles } from '../components/LibraryTiles'
import { EmptyState, PageError } from '../components/QueryStates'
import { SongFormDialog } from '../components/SongFormDialog'
import { AddSongFromLinkDialog } from '../components/AddFromLinkDialog'
import { CatalogDialog } from '../components/CatalogDialog'
import { formatDuration } from '../lib/music'
import { authorPath } from '../api/writers'
import { XIcon } from '../components/icons'
import { VerifiedMark } from '../components/VerifiedMark'
import { WriterAvatar } from '../components/WriterAvatar'
import { useConfirm } from '../lib/use-confirm'

const FILTERS: { value: ArchivedFilter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
]

/**
 * The user's songs: every library at once (the default), or one picked with
 * `?band=personal` / `?band=<id>`. Search, filter, add.
 */
export function SongsPage() {
  const [params, setParams] = useSearchParams()
  const bandParam = params.get('band')
  // `ALL_LIBRARIES`, `null` (personal) or a band id.
  const library = bandParam === null ? ALL_LIBRARIES : bandParam === 'personal' ? null : bandParam
  // New and catalog songs go to the library being shown; from "All songs", to the personal one.
  const targetBandId = library === ALL_LIBRARIES ? null : library
  const archived = (params.get('show') as ArchivedFilter | null) ?? 'active'
  const writerId = params.get('writer')
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search.trim())
  const [creating, setCreating] = useState(false)
  const [browsing, setBrowsing] = useState(false)
  const [linking, setLinking] = useState(false)
  const navigate = useNavigate()
  const bands = useQuery(bandsQueryOptions)

  // A page at a time; more load as the end of the list scrolls into view.
  const songs = useInfiniteQuery(songsPagesQueryOptions({ bandId: library, q, archived, writerId }))
  const list = songs.data?.pages.flat()
  // In "All songs", say which library each song is in.
  const libraryOf = (song: Song) =>
    library !== ALL_LIBRARIES ? undefined : song.bandId ? (bands.data?.find((b) => b.id === song.bandId)?.name ?? 'Band') : 'Personal'
  const writerName = writerId
    ? list?.flatMap((song) => song.writers).find((w) => w.id === writerId)?.name
    : undefined

  // Drag a song onto a library tile to copy it there.
  const [dragging, setDragging] = useState<Song | null>(null)
  const copy = useCopySong()
  const [copied, setCopied] = useState<{ song: Song; from: string } | null>(null)
  const copiedTo = copied ? (copied.song.bandId ? (bands.data?.find((b) => b.id === copied.song.bandId)?.name ?? 'the band') : 'Personal') : ''

  const setParam = (name: string, value: string | null) =>
    setParams(
      (p) => {
        if (value) p.set(name, value)
        else p.delete(name)
        return p
      },
      { replace: true },
    )

  return (
    <>
      <PageHeader
        title="My Songs"
        description="Your repertoire: each song’s key, tempo, length and chart, ready to drop into any setlist."
        actions={
          <>
            <Button variant="outline" icon={<SearchIcon />} onClick={() => setBrowsing(true)}>
              Add from catalog
            </Button>
            <Button variant="outline" onClick={() => setLinking(true)}>
              Add from a link
            </Button>
            <Button icon={<PlusIcon />} onClick={() => setCreating(true)}>
              New song
            </Button>
          </>
        }
      />

      {writerId && (
        <div className="mb-4 flex items-center gap-2 text-sm">
          <span className="text-white/60">Written by</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-violet/20 py-1 pr-1 pl-3 font-medium text-[#d9cfff]">
            {writerName ?? 'this writer'}
            <button type="button" aria-label="Show all writers' songs" onClick={() => setParam('writer', null)} className="grid size-6 place-items-center rounded-full hover:bg-white/15">
              <XIcon size={14} />
            </button>
          </span>
        </div>
      )}

      <LibraryTiles
        value={library}
        onChange={(id) => setParam('band', id === ALL_LIBRARIES ? null : (id ?? 'personal'))}
        dragging={dragging}
        onDropSong={(song, bandId) => {
          setDragging(null)
          copy.mutate({ id: song.id, bandId }, { onSuccess: (created) => setCopied({ song: created, from: song.title }) })
        }}
      />
      {(copy.isPending || copy.error || copied) && (
        <div role="status" className="mb-4">
          {copy.isPending ? (
            <p className="text-sm text-white/60">Copying…</p>
          ) : copy.error ? (
            <Alert>Couldn’t copy: {errorMessage(copy.error)}</Alert>
          ) : copied ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/75">
              <span>
                Copied “{copied.from}” to <strong className="font-medium text-white">{copiedTo}</strong>.
              </span>
              <Link to={`/my-songs/${copied.song.id}`} className="text-violet hover:underline">
                Open the copy
              </Link>
              <button type="button" className="text-white/50 hover:text-white" onClick={() => setCopied(null)}>
                Dismiss
              </button>
            </p>
          ) : null}
        </div>
      )}

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
          <input
            type="search"
            aria-label="Search songs"
            placeholder="Search title, artist or writer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={fieldClasses({ extra: 'h-12 pl-11' })}
          />
        </div>
        <div className="flex rounded-full border border-white/15 bg-white/5 p-1" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={archived === f.value}
              onClick={() => setParam('show', f.value === 'active' ? null : f.value)}
              className={[
                'rounded-full px-4 py-2 text-sm font-medium transition',
                archived === f.value ? 'bg-white text-ink' : 'text-white/70 hover:text-white',
              ].join(' ')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* A failed later page keeps the songs already shown; LoadMore reports it. */}
      {songs.isError && !songs.isFetchNextPageError ? (
        <PageError error={songs.error} retry={() => songs.refetch()} notFoundLabel="band" />
      ) : songs.isPending ? (
        <SongListSkeleton />
      ) : !list?.length ? (
        q || archived !== 'active' || writerId ? (
          <EmptyState title="No matching songs" description="Try another search or filter." />
        ) : (
          <EmptyState
            icon={<MusicIcon size={24} />}
            title="No songs yet"
            description="Add the songs you play once, with their key, tempo and chart. Then build setlists from them in seconds."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button icon={<PlusIcon />} onClick={() => setCreating(true)}>Add your first song</Button>
                <Button variant="outline" icon={<SearchIcon />} onClick={() => setBrowsing(true)}>Browse the catalog</Button>
              </div>
            }
          />
        )
      ) : (
        <>
          <ul className={['divide-y divide-white/10 rounded-3xl border border-white/10 bg-white/[0.04] transition', songs.isPlaceholderData ? 'opacity-60' : ''].join(' ')}>
            {list.map((song) => (
              <SongRow
                key={song.id}
                song={song}
                libraryName={libraryOf(song)}
                onDragStart={() => {
                  setCopied(null)
                  copy.reset()
                  setDragging(song)
                }}
                onDragEnd={() => setDragging(null)}
              />
            ))}
          </ul>
          <LoadMore
            hasMore={songs.hasNextPage}
            loading={songs.isFetchingNextPage}
            error={songs.isFetchNextPageError ? songs.error : null}
            onLoad={() => void songs.fetchNextPage()}
            shown={list.length}
            paged={songs.data.pages.length > 1}
            noun="songs"
          />
        </>
      )}

      {browsing && <CatalogDialog bandId={targetBandId} checkLibrary={library} onClose={() => setBrowsing(false)} />}
      {linking && <AddSongFromLinkDialog bandId={targetBandId} onClose={() => setLinking(false)} onAdded={(song) => navigate(`/my-songs/${song.id}`)} />}
      {creating && (
        <SongFormDialog bandId={targetBandId} onClose={() => setCreating(false)} onSaved={(song) => navigate(`/my-songs/${song.id}`)} />
      )}
    </>
  )
}

/**
 * A song in the list: opens the song, with edit, copy, archive and delete
 * beside it. Drag it onto a library tile to copy it there.
 */
function SongRow({
  song,
  libraryName,
  onDragStart,
  onDragEnd,
}: {
  song: Song
  libraryName?: string
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [copying, setCopying] = useState(false)
  const [dragged, setDragged] = useState(false)
  const update = useUpdateSong()
  const remove = useDeleteSong()
  const sync = useSyncSongFromCatalog()
  const confirm = useConfirm()
  const inUse = remove.error instanceof ApiError && remove.error.status === 409
  const busy = update.isPending || remove.isPending || sync.isPending

  async function onSync() {
    const ok = await confirm({
      title: `Sync “${song.title}” from the catalog?`,
      description:
        'Its title, artist, key, BPM, time signature, theme, length, reference link and writers are replaced with the catalog’s, and its chart too when the catalog has one. Changes you made to those are lost. Capo, tuning, tags and notes stay.',
      confirmLabel: 'Sync from catalog',
      tone: 'default',
    })
    if (ok) sync.mutate(song.id)
  }

  async function onDelete() {
    if (await confirm({ title: `Delete “${song.title}”?`, description: 'This can’t be undone.', confirmLabel: 'Delete song' })) remove.mutate(song.id)
  }

  // A row of icon buttons from small screens up; behind ⋯ on phones.
  const actions: (MenuAction & { hint: string })[] = [
    { label: 'Edit', hint: `Edit ${song.title}`, icon: <EditIcon size={16} />, onSelect: () => setEditing(true) },
    // Only songs added from the catalog have something to sync with.
    ...(song.catalogSongId
      ? [{ label: 'Sync from catalog', hint: `Sync ${song.title} from the catalog`, icon: <SyncIcon size={16} />, onSelect: () => void onSync(), disabled: busy }]
      : []),
    { label: 'Copy to library', hint: `Copy ${song.title} to another library`, icon: <CopyIcon size={16} />, onSelect: () => setCopying(true) },
    {
      label: song.archivedAt ? 'Restore' : 'Archive',
      hint: `${song.archivedAt ? 'Restore' : 'Archive'} ${song.title}`,
      icon: song.archivedAt ? <UndoIcon size={16} /> : <ArchiveIcon size={16} />,
      onSelect: () => update.mutate({ id: song.id, archived: !song.archivedAt }),
      disabled: busy,
    },
    { label: 'Delete', hint: `Delete ${song.title}`, icon: <TrashIcon size={16} />, onSelect: () => void onDelete(), disabled: busy, tone: 'danger' },
  ]

  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'copy'
        e.dataTransfer.setData('text/plain', song.title)
        setDragged(true)
        onDragStart()
      }}
      onDragEnd={() => {
        setDragged(false)
        onDragEnd()
      }}
      className={['group transition first:rounded-t-3xl last:rounded-b-3xl hover:bg-white/5', dragged ? 'opacity-50' : ''].join(' ')}
    >
      <div className="flex items-center gap-1 pr-2 sm:gap-4 sm:pr-3">
        <span
          className="hidden cursor-grab pl-2 text-white/25 transition group-hover:text-white/60 active:cursor-grabbing sm:block"
          title="Drag onto a library to copy"
          aria-hidden
        >
          <GripIcon size={16} />
        </span>
        <div className="relative flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 sm:gap-4 sm:py-4 sm:pl-0">
          <WriterAvatar writers={song.writers} />
          <div className="min-w-0 flex-1">
            {/* Labels go under the title until there's room for both on one line. */}
            <div className="flex flex-col gap-x-2 gap-y-1 lg:flex-row lg:items-center">
              <span className="line-clamp-2 min-w-0 font-medium wrap-anywhere sm:line-clamp-none sm:truncate">
                {/* Stretched over the row, so the authors' links can sit on top rather than inside it.
                    Links aren't draggable, so dragging anywhere on the row moves the song. */}
                <Link
                  to={`/my-songs/${song.id}`}
                  draggable={false}
                  className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-violet"
                >
                  {song.title}
                </Link>
              </span>
              <div className="flex flex-wrap items-center gap-1 empty:hidden max-sm:*:px-2 max-sm:*:py-px max-sm:*:text-[11px] sm:gap-1.5 lg:shrink-0 lg:flex-nowrap">
                {libraryName && <span className="max-w-28 truncate rounded-full sm:max-w-40 bg-white/10 px-2 py-0.5 text-xs text-white/65">{libraryName}</span>}
                {song.theme && <Badge tone="gold">{songThemeLabel(song.theme)}</Badge>}
                {song.archivedAt && <Badge>Archived</Badge>}
                {song.chart && <Badge tone="violet">Chart</Badge>}
              </div>
            </div>
            <div className="mt-0.5 flex min-h-5 flex-wrap gap-x-2 text-sm text-white/60">
              {song.writers.length > 0 && (
                <span className="max-w-full wrap-anywhere">
                  by{' '}
                  {song.writers.map((w, i) => (
                    <Fragment key={w.id}>
                      {i > 0 && ', '}
                      <Link to={authorPath(w.id)} draggable={false} title={`About ${w.name}`} className="relative z-10 text-[#d9cfff] underline-offset-4 hover:underline">
                        {w.name}
                      </Link>
                      {w.verified && <VerifiedMark size={14} className="ml-1" />}
                    </Fragment>
                  ))}
                </span>
              )}
              {song.artist && (
                <span className="max-w-full truncate">
                  {song.writers.length > 0 && '· '}
                  {song.artist}
                </span>
              )}
              {song.tags.length > 0 && <span className="max-w-full truncate">{song.tags.join(' · ')}</span>}
            </div>
          </div>
          <dl className="hidden shrink-0 grid-cols-3 gap-6 text-right text-sm tabular-nums md:grid">
            <Meta label="Key" value={song.key} />
            <Meta label="BPM" value={song.bpm} />
            <Meta label="Length" value={song.durationSec != null ? formatDuration(song.durationSec) : null} />
          </dl>
          <span className="text-sm text-white/70 tabular-nums md:hidden">{song.key ?? ''}</span>
        </div>
        <MoreMenu size="sm" className="sm:hidden" label={`Actions for ${song.title}`} actions={actions} />
        <div className="hidden shrink-0 items-center sm:flex" role="group" aria-label={`${song.title} actions`}>
          {actions.map((a) => (
            <IconButton key={a.label} size="sm" tone={a.tone} label={a.hint} disabled={a.disabled} onClick={a.onSelect}>
              {a.icon}
            </IconButton>
          ))}
        </div>
      </div>

      {(remove.error || update.error || sync.error) && (
        <Alert className="mx-5 mb-4">
          {inUse ? (
            <>
              This song is in a setlist, so it can’t be deleted.{' '}
              {!song.archivedAt && (
                <button type="button" className="font-medium underline" onClick={() => update.mutate({ id: song.id, archived: true }, { onSuccess: () => remove.reset() })}>
                  Archive it instead
                </button>
              )}
            </>
          ) : (
            errorMessage(remove.error ?? update.error ?? sync.error)
          )}
        </Alert>
      )}

      {editing && <SongFormDialog song={song} onClose={() => setEditing(false)} />}
      {copying && <CopySongDialog song={song} onClose={() => setCopying(false)} />}
    </li>
  )
}

function Meta({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div className="w-14">
      <dt className="text-[11px] tracking-wider text-white/45 uppercase">{label}</dt>
      <dd className={value == null ? 'text-white/30' : ''}>{value ?? '–'}</dd>
    </div>
  )
}

function SongListSkeleton() {
  return (
    <div className="space-y-px overflow-hidden rounded-3xl border border-white/10" role="status" aria-label="Loading songs">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="h-[72px] animate-pulse bg-white/[0.04]" />
      ))}
    </div>
  )
}
