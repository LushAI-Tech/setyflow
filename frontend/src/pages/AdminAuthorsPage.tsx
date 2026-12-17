import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Alert, fieldClasses, IconButton } from '@setlist/design-system'
import { type AdminAuthorSummary, adminAuthorsQueryOptions, type AuthorFilter, useDeleteWriter, useUpdateWriter, writerPath } from '../api/writers'
import { PageHeader } from '../components/AppShell'
import { EditIcon, MergeIcon, SearchIcon, TrashIcon, VerifyIcon } from '../components/icons'
import { LoadMore } from '../components/LoadMore'
import { MergeAuthorDialog } from '../components/MergeAuthorDialog'
import { type MenuAction, MoreMenu } from '../components/MoreMenu'
import { BackLink, EmptyState, PageError, PageLoading } from '../components/QueryStates'
import { VerifiedMark } from '../components/VerifiedMark'
import { WriterAvatar } from '../components/WriterAvatar'
import { authorFacts } from '../lib/author'
import { errorMessage } from '../lib/errors'
import { useConfirm } from '../lib/use-confirm'
import { useDebouncedValue } from '../lib/use-debounced-value'

const FILTERS: { value: AuthorFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'verified', label: 'Verified' },
  { value: 'unused', label: 'Not used' },
]

/** Admin: every author, to verify them, merge duplicates and delete the ones no song uses. */
export function AdminAuthorsPage() {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<AuthorFilter>('all')
  const q = useDebouncedValue(search.trim())
  const authors = useInfiniteQuery(adminAuthorsQueryOptions(q, filter))
  const list = authors.data?.pages.flat()

  return (
    <>
      <BackLink to="/admin/catalog">Catalog</BackLink>
      <PageHeader
        eyebrow="Admin"
        title="Authors"
        description="Everyone credited on a song, including names people typed into their own libraries. Verify the ones you know, and merge duplicates."
      />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex rounded-full border border-white/15 bg-white/5 p-1" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={[
                'rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition max-sm:flex-1 max-sm:px-2',
                filter === f.value ? 'bg-white text-ink' : 'text-white/70 hover:text-white',
              ].join(' ')}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-white/50" />
          <input
            type="search"
            aria-label="Search authors"
            placeholder="Search by name"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
            className={fieldClasses({ extra: 'h-12 pl-11' })}
          />
        </div>
      </div>

      {authors.isError && !authors.isFetchNextPageError ? (
        <PageError error={authors.error} retry={() => authors.refetch()} />
      ) : authors.isPending ? (
        <PageLoading label="Loading authors" />
      ) : !list?.length ? (
        <EmptyState title={q ? 'No matching authors' : filter === 'unused' ? 'Every author is used' : filter === 'verified' ? 'No verified authors yet' : 'No authors yet'} />
      ) : (
        <>
          <ul
            aria-label="Authors"
            className={['divide-y divide-white/10 rounded-3xl border border-white/10 bg-white/[0.04] transition', authors.isPlaceholderData ? 'opacity-60' : ''].join(' ')}
          >
            {list.map((author) => (
              <AuthorRow key={author.id} author={author} />
            ))}
          </ul>
          <LoadMore
            hasMore={authors.hasNextPage}
            loading={authors.isFetchingNextPage}
            error={authors.isFetchNextPageError ? authors.error : null}
            onLoad={() => void authors.fetchNextPage()}
            shown={list.length}
            paged={authors.data.pages.length > 1}
            noun="authors"
          />
        </>
      )}
    </>
  )
}

function AuthorRow({ author }: { author: AdminAuthorSummary }) {
  const [merging, setMerging] = useState(false)
  const update = useUpdateWriter(author.id)
  const remove = useDeleteWriter()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const busy = update.isPending || remove.isPending
  const error = update.error ?? remove.error
  const facts = authorFacts(author)

  async function onDelete() {
    if (await confirm({ title: `Delete ${author.name}?`, description: 'No song credits them. This can’t be undone.', confirmLabel: 'Delete author' })) remove.mutate(author.id)
  }

  const actions: MenuAction[] = [
    { label: author.verified ? 'Remove verified' : 'Verify', icon: <VerifyIcon size={16} />, onSelect: () => update.mutate({ verified: !author.verified }), disabled: busy },
    { label: 'Edit', icon: <EditIcon size={16} />, onSelect: () => navigate(writerPath(author.id)) },
    { label: 'Merge into…', icon: <MergeIcon size={16} />, onSelect: () => setMerging(true), disabled: busy },
    // Only offered when nothing would lose its credit.
    ...(author.creditCount === 0 ? [{ label: 'Delete', icon: <TrashIcon size={16} />, onSelect: () => void onDelete(), disabled: busy, tone: 'danger' as const }] : []),
  ]

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3 sm:gap-4">
        <span aria-hidden className="shrink-0">
          <WriterAvatar writers={[author]} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="wrap-anywhere">
            <Link to={writerPath(author.id)} className="font-medium underline-offset-4 hover:underline">
              {author.name}
            </Link>{' '}
            {author.verified && <VerifiedMark />}
          </div>
          <div className="text-sm text-white/55 tabular-nums">
            {[author.creditCount === 0 ? 'Not used' : `${author.creditCount} ${author.creditCount === 1 ? 'song' : 'songs'}${author.songCount ? `, ${author.songCount} published` : ''}`, facts]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <MoreMenu size="sm" className="-mr-2 sm:hidden" label={`Actions for ${author.name}`} actions={actions} />
        <div className="hidden shrink-0 items-center sm:flex" role="group" aria-label={`${author.name} actions`}>
          {actions.map((a) => (
            <IconButton key={a.label} size="sm" tone={a.tone} label={`${a.label.replace('…', '')}: ${author.name}`} disabled={a.disabled} onClick={a.onSelect}>
              {a.icon}
            </IconButton>
          ))}
        </div>
      </div>
      {error && <Alert className="mt-3">{errorMessage(error)}</Alert>}
      {merging && <MergeAuthorDialog writer={author} onClose={() => setMerging(false)} />}
    </li>
  )
}
