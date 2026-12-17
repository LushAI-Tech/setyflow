import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useDebouncedValue } from '../lib/use-debounced-value'
import type { FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Badge, Button, buttonClasses, fieldClasses, TextField } from '@setlist/design-system'
import {
  type AdminCatalogSong,
  adminCatalogQueryOptions,
  catalogKeys,
  type CatalogImport,
  catalogImportsQueryOptions,
  type CatalogStatus,
  catalogSummaryQueryOptions,
  useDeleteCatalogSong,
  useStartImport,
  useUpdateCatalogSong,
} from '../api/catalog'
import { PageHeader } from '../components/AppShell'
import { type MenuAction, MoreMenu } from '../components/MoreMenu'
import { CatalogSongSummary } from '../components/CatalogDialog'
import { WriterAvatar } from '../components/WriterAvatar'
import { CatalogSongFormDialog } from '../components/CatalogSongFormDialog'
import { CheckIcon, EditIcon, PlusIcon, SearchIcon, TrashIcon, UndoIcon, UsersIcon, XIcon } from '../components/icons'
import { EmptyState, PageError } from '../components/QueryStates'
import { ApiError } from '../lib/api'
import { errorMessage, fieldError } from '../lib/errors'
import { useConfirm } from '../lib/use-confirm'

const TABS: { status: CatalogStatus; label: string }[] = [
  { status: 'published', label: 'Published' },
  { status: 'draft', label: 'To review' },
  { status: 'rejected', label: 'Rejected' },
]

/** Admin: curate the global catalog and run the importer. Opens on what's published. */
export function AdminCatalogPage() {
  const [status, setStatus] = useState<CatalogStatus>('published')
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search.trim())
  const [editing, setEditing] = useState<AdminCatalogSong | 'new' | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const summary = useQuery(catalogSummaryQueryOptions)
  const list = useQuery(adminCatalogQueryOptions(status, q))
  const update = useUpdateCatalogSong()
  const remove = useDeleteCatalogSong()
  const confirm = useConfirm()
  const [bulkError, setBulkError] = useState<string | null>(null)

  const counts = summary.data?.counts
  const visibleSelected = (list.data ?? []).filter((s) => selected.has(s.id))

  function changeTab(next: CatalogStatus) {
    setStatus(next)
    setSelected(new Set())
    setBulkError(null)
  }

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function publishSelected() {
    setBulkError(null)
    const failed: string[] = []
    for (const song of visibleSelected) {
      try {
        await update.mutateAsync({ id: song.id, status: 'published' })
      } catch (error) {
        failed.push(`${song.title}: ${errorMessage(error)}`)
      }
    }
    setSelected(new Set())
    if (failed.length) setBulkError(`Not published: ${failed.join(' · ')}`)
  }

  async function deleteSong(song: AdminCatalogSong) {
    const ok = await confirm({
      title: `Delete “${song.title}” from the catalog?`,
      description: 'Songs already in people’s libraries keep their copy.',
      confirmLabel: 'Delete from catalog',
    })
    if (ok) remove.mutate(song.id)
  }

  /** What can be done with a song, by tab: buttons from small screens up, behind ⋯ on phones. */
  function actionsFor(song: AdminCatalogSong, busy: boolean): (MenuAction & { hint: string; primary?: boolean })[] {
    const move = (to: CatalogStatus) => () => update.mutate({ id: song.id, status: to })
    const edit = { label: 'Edit', hint: `Edit ${song.title}`, icon: <EditIcon size={16} />, onSelect: () => setEditing(song) }
    if (status === 'draft') {
      return [
        edit,
        { label: 'Publish', hint: `Publish ${song.title}`, icon: <CheckIcon size={16} />, onSelect: move('published'), disabled: busy, primary: true },
        { label: 'Reject', hint: `Reject ${song.title}`, icon: <XIcon size={16} />, onSelect: move('rejected'), disabled: busy },
      ]
    }
    return [
      edit,
      status === 'published'
        ? { label: 'Unpublish', hint: `Unpublish ${song.title}`, icon: <UndoIcon size={16} />, onSelect: move('draft'), disabled: busy }
        : { label: 'Back to review', hint: `Restore ${song.title}`, icon: <UndoIcon size={16} />, onSelect: move('draft'), disabled: busy },
      { label: 'Delete', hint: `Delete ${song.title}`, icon: <TrashIcon size={16} />, onSelect: () => void deleteSong(song), disabled: busy, tone: 'danger' },
    ]
  }

  const rowError = (song: AdminCatalogSong) =>
    update.variables?.id === song.id && update.error
      ? update.error
      : remove.variables === song.id && remove.error
        ? remove.error
        : null

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        actionsAt="top"
        title="Song catalog"
        description="Shared facts about well-known songs that everyone can add to their library. Imported songs wait here until you publish them."
        actions={
          <>
            <Link to="/admin/catalog/authors" className={buttonClasses({ variant: 'outline' })}>
              <UsersIcon size={16} /> Authors
            </Link>
            <Button icon={<PlusIcon />} onClick={() => setEditing('new')}>
              New catalog song
            </Button>
          </>
        }
      />

      <ImportPanel configured={summary.data?.importerConfigured} />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex rounded-full border border-white/15 bg-white/5 p-1" role="tablist" aria-label="Catalog status">
          {TABS.map((tab) => (
            <button
              key={tab.status}
              type="button"
              role="tab"
              aria-selected={status === tab.status}
              onClick={() => changeTab(tab.status)}
              className={[
                'rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition max-sm:flex-1 max-sm:px-2 max-sm:text-[13px]',
                status === tab.status ? 'bg-white text-ink' : 'text-white/70 hover:text-white',
              ].join(' ')}
            >
              {tab.label}
              {counts && <span className="ml-1 tabular-nums opacity-60 sm:ml-1.5">{counts[tab.status]}</span>}
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
          <input
            type="search"
            aria-label="Search the catalog"
            placeholder="Search title, artist or writer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={fieldClasses({ extra: 'h-12 pl-11' })}
          />
        </div>
      </div>

      {status === 'draft' && visibleSelected.length > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-violet/40 bg-violet/10 px-4 py-3 text-sm">
          <span className="flex-1">{visibleSelected.length} selected</span>
          <Button size="sm" icon={<CheckIcon />} disabled={update.isPending} onClick={() => void publishSelected()}>
            Publish selected
          </Button>
        </div>
      )}
      {bulkError && <Alert className="mb-4">{bulkError}</Alert>}

      {list.isError ? (
        <PageError error={list.error} retry={() => list.refetch()} />
      ) : list.isPending ? (
        <p className="py-10 text-center text-white/60" role="status">
          Loading…
        </p>
      ) : list.data.length === 0 ? (
        <EmptyState
          title={q ? 'No matching songs' : status === 'draft' ? 'Nothing to review' : status === 'published' ? 'No published songs yet' : 'Nothing rejected'}
          description={status === 'draft' && !q ? 'Run an import above, or add a song yourself.' : undefined}
        />
      ) : (
        <ul
          aria-label="Catalog songs"
          className={['divide-y divide-white/10 rounded-3xl border border-white/10 bg-white/[0.04]', list.isPlaceholderData ? 'opacity-60' : ''].join(' ')}
        >
          {list.data.map((song) => {
            const error = rowError(song)
            const busy = (update.isPending && update.variables?.id === song.id) || (remove.isPending && remove.variables === song.id)
            const actions = actionsFor(song, busy)
            return (
              <li key={song.id} className="px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex items-center gap-3 sm:gap-4">
                  {status === 'draft' && (
                    <input
                      type="checkbox"
                      aria-label={`Select ${song.title}`}
                      checked={selected.has(song.id)}
                      onChange={() => toggle(song.id)}
                      className="size-4 shrink-0 accent-violet"
                    />
                  )}
                  <WriterAvatar writers={song.writers} />
                  <CatalogSongSummary song={song} adminLinks />
                  <MoreMenu size="sm" className="-mr-2 sm:hidden" label={`Actions for ${song.title}`} actions={actions} />
                  <div className="hidden shrink-0 gap-1.5 sm:flex">
                    {actions.map((a) => (
                      <Button key={a.label} size="xs" variant={a.primary ? 'primary' : 'outline'} icon={a.icon} disabled={a.disabled} onClick={a.onSelect} aria-label={a.hint}>
                        {a.label}
                      </Button>
                    ))}
                  </div>
                </div>
                {(song.reviewNote || song.musicbrainzId) && (
                  <p className="mt-2 text-sm text-white/55">
                    {song.source === 'import' && <Badge className="mr-2">Imported</Badge>}
                    {song.reviewNote}
                    {song.musicbrainzId && (
                      <>
                        {song.reviewNote && ' · '}
                        <a href={`https://musicbrainz.org/recording/${song.musicbrainzId}`} target="_blank" rel="noreferrer noopener" className="text-violet hover:underline">
                          MusicBrainz
                        </a>
                      </>
                    )}
                  </p>
                )}
                {error && (
                  <Alert className="mt-3">
                    {error instanceof ApiError && error.status === 409 ? (
                      <>
                        A published song already has this title and original artist.{' '}
                        <button type="button" className="font-medium underline" onClick={() => update.mutate({ id: song.id, status: 'published', allowDuplicate: true })}>
                          Publish anyway
                        </button>
                      </>
                    ) : (
                      errorMessage(error)
                    )}
                  </Alert>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {editing && <CatalogSongFormDialog song={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

/** Start an import and follow recent ones. */
function ImportPanel({ configured }: { configured: boolean | undefined }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState('10')
  const imports = useQuery(catalogImportsQueryOptions)
  const start = useStartImport()
  const running = imports.data?.find((i) => i.status === 'running')
  const queryClient = useQueryClient()

  // When an import finishes, its drafts appear: reload the lists and counts.
  const wasRunning = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (wasRunning.current && !running) void queryClient.invalidateQueries({ queryKey: catalogKeys.admin })
    wasRunning.current = running?.id
  }, [running, queryClient])

  function submit(e: FormEvent) {
    e.preventDefault()
    start.mutate({ query: query.trim(), limit: Number(limit) || 10 }, { onSuccess: () => setQuery('') })
  }

  return (
    <section aria-label="Import songs" className="mb-8 rounded-3xl border border-white/10 bg-black/15 p-5 sm:p-6">
      <h2 className="text-lg font-medium">Import songs</h2>
      <p className="mt-1 text-sm text-white/60">
        Looks songs up in MusicBrainz, an open music database, and has Claude tidy the results. Everything lands under “To review” first.
      </p>
      {configured === false ? (
        <Alert tone="info" className="mt-4">
          The importer isn’t set up on the server. Add <code>MUSICBRAINZ_USER_AGENT</code> and <code>ANTHROPIC_API_KEY</code> to the backend’s <code>.env</code> and restart it.
        </Alert>
      ) : (
        <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start">
          <TextField
            className="flex-1"
            label="Search"
            placeholder={'amazing grace, or artist:"Hillsong Worship"'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            error={fieldError(start.error, 'query') ?? (start.error && !fieldError(start.error, 'limit') ? errorMessage(start.error) : undefined)}
            maxLength={200}
          />
          <TextField className="sm:w-28" label="Up to" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} error={fieldError(start.error, 'limit')} hint="songs" />
          <Button type="submit" className="sm:mt-7" disabled={!query.trim() || !!running || start.isPending}>
            {running ? 'Importing…' : 'Start import'}
          </Button>
        </form>
      )}
      {imports.data && imports.data.length > 0 && (
        <ul aria-label="Recent imports" className="mt-5 space-y-2 text-sm">
          {imports.data.slice(0, 5).map((job) => (
            <ImportRow key={job.id} job={job} />
          ))}
        </ul>
      )}
    </section>
  )
}

function ImportRow({ job }: { job: CatalogImport }) {
  const when = new Date(job.startedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Badge tone={job.status === 'failed' ? undefined : 'violet'}>
        {job.status === 'running' ? 'Running' : job.status === 'done' ? 'Done' : 'Failed'}
      </Badge>
      <span className="font-medium">“{job.query}”</span>
      <span className="text-white/55">
        {job.status === 'running'
          ? job.found
            ? `${job.found} found, tidying up…`
            : 'Searching…'
          : job.status === 'done'
            ? `${job.created} new to review${job.skipped ? `, ${job.skipped} skipped (duplicates or not songs)` : ''}`
            : job.error}
      </span>
      <span className="text-white/40">{when}</span>
    </li>
  )
}
