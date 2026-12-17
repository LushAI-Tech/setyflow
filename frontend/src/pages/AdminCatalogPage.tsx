import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, buttonClasses, fieldClasses, Select } from '@setlist/design-system'
import {
  ADMIN_CATALOG_PAGE_SIZE,
  type AdminCatalogSong,
  adminCatalogQueryOptions,
  CATALOG_SORTS,
  type CatalogSort,
  type CatalogStatus,
  catalogSummaryQueryOptions,
  defaultCatalogSort,
  type PublicDomainCollection,
  publicDomainCollectionsQueryOptions,
  useDeleteCatalogSong,
  useImportCollection,
  useUpdateCatalogSong,
} from '../api/catalog'
import { PageHeader } from '../components/AppShell'
import { type MenuAction, MoreMenu } from '../components/MoreMenu'
import { CatalogSongSummary } from '../components/CatalogDialog'
import { WriterAvatar } from '../components/WriterAvatar'
import { CatalogFromLinkDialog } from '../components/AddFromLinkDialog'
import { CatalogSongFormDialog } from '../components/CatalogSongFormDialog'
import { CheckIcon, EditIcon, PlusIcon, SearchIcon, TrashIcon, UndoIcon, UsersIcon, XIcon } from '../components/icons'
import { Pagination } from '../components/Pagination'
import { EmptyState, PageError } from '../components/QueryStates'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { useConfirm } from '../lib/use-confirm'

const TABS: { status: CatalogStatus; label: string }[] = [
  { status: 'published', label: 'Published' },
  { status: 'draft', label: 'To review' },
  { status: 'rejected', label: 'Rejected' },
]

/** Admin: curate the global catalog and import public-domain songs. Opens on what's published. */
export function AdminCatalogPage() {
  // Tab, search, sort and page live in the URL, so Back from a song returns to the same place.
  const [params, setParams] = useSearchParams()
  const status = TABS.find((t) => t.status === params.get('status'))?.status ?? 'published'
  const q = params.get('q') ?? ''
  const sort = CATALOG_SORTS.find((s) => s.value === params.get('sort'))?.value ?? defaultCatalogSort(status)
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const [search, setSearch] = useState(q)
  const [linking, setLinking] = useState(false)
  const searchTimer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(searchTimer.current), [])
  // Back and Forward change the search too: show it in the box.
  const [shownQ, setShownQ] = useState(q)
  if (q !== shownQ) {
    setShownQ(q)
    if (q !== search.trim()) setSearch(q)
  }
  const [editing, setEditing] = useState<AdminCatalogSong | 'new' | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const summary = useQuery(catalogSummaryQueryOptions)
  const list = useQuery(adminCatalogQueryOptions(status, q, sort, page))
  const update = useUpdateCatalogSong()
  const remove = useDeleteCatalogSong()
  const confirm = useConfirm()
  const [bulkError, setBulkError] = useState<string | null>(null)

  const counts = summary.data?.counts
  const visible = list.data?.songs ?? []
  const visibleSelected = visible.filter((s) => selected.has(s.id))
  const allSelected = visible.length > 0 && visibleSelected.length === visible.length
  const [bulkBusy, setBulkBusy] = useState(false)
  /** What can be done to many songs at once: publish drafts, delete rejected ones. */
  const bulk = status === 'draft' ? 'publish' : status === 'rejected' ? 'delete' : null
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / ADMIN_CATALOG_PAGE_SIZE))
  const listTop = useRef<HTMLDivElement>(null)

  function show(next: { status?: CatalogStatus; q?: string; sort?: CatalogSort; page?: number }, replace = false) {
    window.clearTimeout(searchTimer.current)
    const to = { status, q, sort, page: 1, ...next }
    const search = new URLSearchParams()
    if (to.status !== 'published') search.set('status', to.status)
    if (to.q) search.set('q', to.q)
    if (to.sort !== defaultCatalogSort(to.status)) search.set('sort', to.sort)
    if (to.page > 1) search.set('page', String(to.page))
    setParams(search, { replace, preventScrollReset: true })
    setSelected(new Set())
    setBulkError(null)
  }

  const changeTab = (next: CatalogStatus) => show({ status: next, q: search.trim(), sort: defaultCatalogSort(next) })

  function changePage(next: number) {
    show({ page: next })
    listTop.current?.scrollIntoView({ block: 'start' })
  }

  /** A new search starts at its first page, once the typing pauses. */
  function changeSearch(value: string) {
    setSearch(value)
    window.clearTimeout(searchTimer.current)
    searchTimer.current = window.setTimeout(() => show({ q: value.trim() }, true), value ? 300 : 0)
  }

  // Publishing or deleting the last songs of the last page empties it: step back.
  const pastEnd = list.isSuccess && !list.isPlaceholderData && page > pages
  useEffect(() => {
    if (!pastEnd) return
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        next.set('page', String(pages))
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  }, [pastEnd, pages, setParams])

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /** One song at a time, so one that fails doesn't stop the rest. */
  async function runBulk(failedLabel: string, action: (song: AdminCatalogSong) => Promise<unknown>) {
    setBulkError(null)
    setBulkBusy(true)
    const failed: string[] = []
    for (const song of visibleSelected) {
      try {
        await action(song)
      } catch (error) {
        failed.push(`${song.title}: ${errorMessage(error)}`)
      }
    }
    setBulkBusy(false)
    setSelected(new Set())
    if (failed.length) setBulkError(`${failedLabel}: ${failed.join(' · ')}`)
  }

  const publishSelected = () => runBulk('Not published', (song) => update.mutateAsync({ id: song.id, status: 'published' }))

  async function deleteSelected() {
    const count = visibleSelected.length
    const ok = await confirm({
      title: count === 1 ? `Delete “${visibleSelected[0].title}” from the catalog?` : `Delete ${count} songs from the catalog?`,
      description: 'This can’t be undone. Songs already in people’s libraries keep their copy. Imported songs can be imported again.',
      confirmLabel: count === 1 ? 'Delete song' : `Delete ${count} songs`,
    })
    if (ok) await runBulk('Not deleted', (song) => remove.mutateAsync(song.id))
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
            <Button variant="outline" onClick={() => setLinking(true)}>
              Add from a link
            </Button>
            <Button icon={<PlusIcon />} onClick={() => setEditing('new')}>
              New catalog song
            </Button>
          </>
        }
      />

      <ImportPanel onImported={() => changeTab('draft')} />

      <div ref={listTop} className="mb-6 flex scroll-mt-24 flex-col gap-3 sm:flex-row sm:items-center">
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
            onChange={(e) => changeSearch(e.target.value)}
            className={fieldClasses({ extra: 'h-12 pl-11' })}
          />
        </div>
        <Select aria-label="Sort songs" className="sm:w-48" value={sort} onChange={(e) => show({ q: search.trim(), sort: e.target.value as CatalogSort })}>
          {CATALOG_SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>

      {bulk && visible.length > 0 && (
        <div
          className={[
            'mb-4 flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-2 text-sm sm:px-5',
            visibleSelected.length ? 'border-violet/40 bg-violet/10' : 'border-white/10 bg-white/[0.04]',
          ].join(' ')}
        >
          <label className="flex flex-1 cursor-pointer items-center gap-3 py-1 sm:gap-4">
            <input
              type="checkbox"
              ref={(box) => {
                if (box) box.indeterminate = visibleSelected.length > 0 && !allSelected
              }}
              checked={allSelected}
              disabled={bulkBusy || list.isPlaceholderData}
              onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((s) => s.id)))}
              className="size-4 shrink-0 accent-violet"
            />
            Select all on this page
          </label>
          {visibleSelected.length > 0 && (
            <>
              <span className="text-white/70 tabular-nums" role="status">
                {visibleSelected.length} selected
              </span>
              {bulk === 'publish' ? (
                <Button size="sm" icon={<CheckIcon />} disabled={bulkBusy || update.isPending || list.isPlaceholderData} onClick={() => void publishSelected()}>
                  {bulkBusy ? 'Publishing…' : 'Publish selected'}
                </Button>
              ) : (
                <Button size="sm" variant="outline" icon={<TrashIcon />} disabled={bulkBusy || remove.isPending || list.isPlaceholderData} onClick={() => void deleteSelected()}>
                  {bulkBusy ? 'Deleting…' : 'Delete selected'}
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {bulkError && <Alert className="mb-4">{bulkError}</Alert>}

      {list.isError ? (
        <PageError error={list.error} retry={() => list.refetch()} />
      ) : list.isPending ? (
        <p className="py-10 text-center text-white/60" role="status">
          Loading…
        </p>
      ) : list.data.songs.length === 0 ? (
        <EmptyState
          title={q ? 'No matching songs' : status === 'draft' ? 'Nothing to review' : status === 'published' ? 'No published songs yet' : 'Nothing rejected'}
          description={status === 'draft' && !q ? 'Run an import above, or add a song yourself.' : undefined}
        />
      ) : (
        <ul
          aria-label="Catalog songs"
          className={['divide-y divide-white/10 rounded-3xl border border-white/10 bg-white/[0.04]', list.isPlaceholderData ? 'opacity-60' : ''].join(' ')}
        >
          {list.data.songs.map((song) => {
            const error = rowError(song)
            const busy = (update.isPending && update.variables?.id === song.id) || (remove.isPending && remove.variables === song.id)
            const actions = actionsFor(song, busy)
            return (
              <li key={song.id} className="px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex items-center gap-3 sm:gap-4">
                  {bulk && (
                    <input
                      type="checkbox"
                      aria-label={`Select ${song.title}`}
                      checked={selected.has(song.id)}
                      disabled={bulkBusy}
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
                {song.reviewNote && <ReviewNote note={song.reviewNote} />}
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
      {list.data && (
        <Pagination page={Math.min(page, pages)} pageSize={ADMIN_CATALOG_PAGE_SIZE} total={list.data.total} onChange={changePage} label="Catalog pages" />
      )}

      {linking && (
        <CatalogFromLinkDialog
          onClose={() => setLinking(false)}
          onAdded={() => {
            setLinking(false)
            changeTab('published')
          }}
        />
      )}
      {editing && <CatalogSongFormDialog song={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

/** Parts of an importer's note that need acting on before publishing. */
const NOTE_FLAGS = [
  { text: 'Check the rights', label: 'Check rights' },
  { text: 'Chords were worked out by a program', label: 'Check chords' },
]

/** The importer's note, folded away; only what needs checking shows at a glance. */
function ReviewNote({ note }: { note: string }) {
  const flags = NOTE_FLAGS.filter((f) => note.includes(f.text))
  return (
    <details className="group mt-1.5 text-xs text-white/50">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded hover:text-white/80 [&::-webkit-details-marker]:hidden">
        {flags.map((f) => (
          <span key={f.label} className="text-amber-200/90">
            {f.label}
          </span>
        ))}
        <span className="underline-offset-4 group-open:hidden hover:underline">Show note</span>
        <span className="hidden underline-offset-4 group-open:inline hover:underline">Hide note</span>
      </summary>
      <p className="mt-1.5 max-w-prose leading-relaxed">{note}</p>
    </details>
  )
}

const COLLECTIONS: Record<PublicDomainCollection['collection'], { name: string; description: string }> = {
  'christmas-songs': { name: 'Christmas carols', description: 'Lyrics, with chords on most of them.' },
  'open-hymnal': { name: 'Hymns from the Open Hymnal Project', description: 'Lyrics, with trial chords on 10 well-known hymns.' },
}

/** Add the public-domain songs that ship with the app, as drafts. */
function ImportPanel({ onImported }: { onImported: () => void }) {
  const collections = useQuery(publicDomainCollectionsQueryOptions)
  const run = useImportCollection()

  return (
    <section aria-labelledby="import-heading" className="mb-8 rounded-3xl border border-white/10 bg-black/15 p-5 sm:p-6">
      <h2 id="import-heading" className="text-lg font-medium">
        Import public-domain songs
      </h2>
      <p className="mt-1 text-sm text-white/60">
        Everything lands under “To review” first. Public domain differs between countries, so check each song’s note before you publish it.
      </p>
      {collections.isError && <Alert className="mt-4">{errorMessage(collections.error)}</Alert>}
      {collections.data && (
        <ul className="mt-4 divide-y divide-white/10">
          {collections.data.map(({ collection, total, imported }) => {
            const { name, description } = COLLECTIONS[collection]
            const left = total - imported
            const busy = run.isPending && run.variables === collection
            return (
              <li key={collection} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                <div className="flex-1">
                  <p className="font-medium">{name}</p>
                  <p className="text-sm text-white/55">
                    {description} {imported ? `${imported} of ${total} imported.` : `${total} songs.`}
                  </p>
                </div>
                {left > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="self-start sm:self-auto"
                    disabled={run.isPending}
                    onClick={() => run.mutate(collection, { onSuccess: onImported })}
                    aria-label={`Import ${left} songs: ${name}`}
                  >
                    {busy ? 'Importing…' : `Import ${left} songs`}
                  </Button>
                ) : (
                  <span className="flex items-center gap-1.5 text-sm text-white/55">
                    <CheckIcon size={16} /> All imported
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {run.error && <Alert className="mt-3">{errorMessage(run.error)}</Alert>}
      {run.data && (
        <p role="status" className="mt-3 text-sm text-white/70">
          {run.data.created} songs added to “To review”.
        </p>
      )}
    </section>
  )
}
