import { Fragment } from 'react'
import { Link } from 'react-router'
import { type SongCredit, writerPath, type WriterRole } from '../api/writers'

const ROLE_ORDER: WriterRole[] = ['words_and_music', 'words', 'music']
const PREFIX: Record<WriterRole, string> = {
  words_and_music: 'Words & music by',
  words: 'Words by',
  music: 'Music by',
}

/** `A, B & C` */
function joinNames(names: React.ReactNode[]) {
  return names.map((name, i) => (
    <Fragment key={i}>
      {i > 0 && (i === names.length - 1 ? ' & ' : ', ')}
      {name}
    </Fragment>
  ))
}

/**
 * "Words & music by A & B · Music by C". With `libraryBandId` set (null =
 * personal), each name links to that writer's songs in the library; with
 * `adminLinks`, to the author's page.
 */
export function Credits({
  writers,
  libraryBandId,
  adminLinks = false,
  className,
}: {
  writers: SongCredit[]
  libraryBandId?: string | null
  adminLinks?: boolean
  className?: string
}) {
  if (!writers.length) return null
  const groups = ROLE_ORDER.map((role) => ({ role, people: writers.filter((w) => w.role === role) })).filter((g) => g.people.length)
  const linked = adminLinks || libraryBandId !== undefined

  return (
    <p className={className}>
      {groups.map((group, g) => (
        <Fragment key={group.role}>
          {g > 0 && <span className="text-white/35"> · </span>}
          <span className="text-white/55">{PREFIX[group.role]} </span>
          {joinNames(
            group.people.map((w) =>
              linked ? (
                <Link
                  key={w.id}
                  to={adminLinks ? writerPath(w.id) : `/my-songs?${new URLSearchParams({ ...(libraryBandId ? { band: libraryBandId } : {}), writer: w.id })}`}
                  className="text-white/90 underline-offset-4 hover:underline"
                  title={adminLinks ? `About ${w.name}` : `Songs by ${w.name} in this library`}
                >
                  {w.name}
                </Link>
              ) : (
                <span key={w.id} className="text-white/90">{w.name}</span>
              ),
            ),
          )}
        </Fragment>
      ))}
    </p>
  )
}

