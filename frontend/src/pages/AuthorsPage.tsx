import { useState } from 'react'
import { Link } from 'react-router'
import { useInfiniteQuery } from '@tanstack/react-query'
import { fieldClasses } from '@setlist/design-system'
import { authorPath, authorsQueryOptions, type AuthorSummary } from '../api/writers'
import { PageHeader } from '../components/AppShell'
import { SearchIcon } from '../components/icons'
import { LoadMore } from '../components/LoadMore'
import { BackLink, EmptyState, PageError, PageLoading } from '../components/QueryStates'
import { VerifiedMark } from '../components/VerifiedMark'
import { WriterAvatar } from '../components/WriterAvatar'
import { authorFacts } from '../lib/author'
import { useDebouncedValue } from '../lib/use-debounced-value'

/** Every song author, as cards that open their page. */
export function AuthorsPage() {
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search.trim())
  const authors = useInfiniteQuery(authorsQueryOptions(q))
  const list = authors.data?.pages.flat()

  return (
    <>
      <BackLink to="/my-songs">My Songs</BackLink>
      <PageHeader title="All authors" description="The people who wrote the songs." />
      <div className="relative mb-6">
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

      {/* A failed later page keeps the authors already shown; LoadMore reports it. */}
      {authors.isError && !authors.isFetchNextPageError ? (
        <PageError error={authors.error} retry={() => authors.refetch()} />
      ) : authors.isPending ? (
        <PageLoading label="Loading authors" />
      ) : !list?.length ? (
        <EmptyState
          title={q ? 'No matching authors' : 'No authors yet'}
          description={q ? 'Try another name.' : 'Authors appear here once a song in the catalog credits them.'}
        />
      ) : (
        <>
          <ul className={['grid grid-cols-1 gap-3 transition sm:grid-cols-2 lg:grid-cols-3', authors.isPlaceholderData ? 'opacity-60' : ''].join(' ')}>
            {list.map((author) => (
              <li key={author.id}>
                <AuthorCard author={author} />
              </li>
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

function AuthorCard({ author }: { author: AuthorSummary }) {
  const facts = authorFacts(author)
  return (
    <Link
      to={authorPath(author.id)}
      className="flex h-full items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-4 transition hover:border-white/25 hover:bg-white/[0.08]"
    >
      {/* The name is right beside it. */}
      <span aria-hidden className="shrink-0">
        <WriterAvatar writers={[author]} size="card" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="line-clamp-2 font-medium wrap-anywhere">{author.name}</span>
          {/* Outside the clamp, so a long name can't hide it. */}
          {author.verified && <VerifiedMark />}
        </span>
        {facts && <span className="block truncate text-sm text-white/60">{facts}</span>}
        <span className="block text-sm text-white/45 tabular-nums">
          {author.songCount === 0 ? 'No catalog songs' : `${author.songCount} catalog ${author.songCount === 1 ? 'song' : 'songs'}`}
        </span>
      </span>
    </Link>
  )
}
