import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { buttonClasses } from '@setlist/design-system'
import { authorQueryOptions } from '../api/writers'
import { PageHeader } from '../components/AppShell'
import { AuthorAbout, AuthorSongs } from '../components/AuthorDetails'
import { BackLink, PageError, PageLoading } from '../components/QueryStates'
import { VerifiedMark } from '../components/VerifiedMark'
import { WriterAvatar } from '../components/WriterAvatar'
import { authorFacts } from '../lib/author'

/** A song author, read-only, for every signed-in user. Admins edit them from the catalog. */
export function AuthorPage() {
  const { writerId = '' } = useParams()
  const writer = useQuery(authorQueryOptions(writerId))

  if (writer.isPending) return <PageLoading />
  if (writer.isError) return <PageError error={writer.error} retry={() => writer.refetch()} notFoundLabel="author" />
  const w = writer.data

  return (
    <>
      <BackLink to="/my-songs">My Songs</BackLink>
      <div className="flex flex-col gap-x-6 sm:flex-row sm:items-start">
        <WriterAvatar writers={[w]} size="lg" className="mb-4" />
        <div className="min-w-0 flex-1">
          <PageHeader
            eyebrow="Author"
            title={
              <>
                {w.name} {w.verified && <VerifiedMark size={26} />}
              </>
            }
            description={authorFacts(w)}
            actions={
              <>
                <Link to={`/my-songs?writer=${w.id}`} className={buttonClasses({ variant: 'outline' })}>
                  Your songs by this author
                </Link>
                <Link to="/authors" className={buttonClasses({ variant: 'outline' })}>
                  All authors
                </Link>
              </>
            }
          />
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <AuthorAbout writer={w} empty="Nothing has been written about this author yet." />
        <AuthorSongs songs={w.songs} />
      </div>
    </>
  )
}
