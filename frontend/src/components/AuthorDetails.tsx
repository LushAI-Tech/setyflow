import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Badge } from '@setlist/design-system'
import { CATALOG_STATUS } from '../api/catalog'
import { WRITER_ROLE_LABEL, type WriterDetails } from '../api/writers'

/** An author's bio and website, or `empty` when there's neither. */
export function AuthorAbout({ writer, empty }: { writer: WriterDetails; empty: ReactNode }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6" aria-labelledby="about-heading">
      <h2 id="about-heading" className="mb-3 text-lg font-medium">
        About
      </h2>
      {writer.bio ? (
        <p className="leading-relaxed whitespace-pre-line text-white/80 wrap-anywhere">{writer.bio}</p>
      ) : (
        <p className="text-white/60">{empty}</p>
      )}
      {writer.websiteUrl && (
        <a href={writer.websiteUrl} target="_blank" rel="noreferrer noopener" className="mt-4 inline-block text-sm break-all text-violet hover:underline">
          {writer.websiteUrl}
        </a>
      )}
    </section>
  )
}

/** The catalog songs crediting an author; `linked` to their admin pages. */
export function AuthorSongs({ songs, linked = false }: { songs: WriterDetails['songs']; linked?: boolean }) {
  const row = 'flex items-center gap-3 px-5 py-3'
  return (
    <section className="min-w-0 rounded-3xl border border-white/10 bg-white/[0.04]" aria-labelledby="songs-heading">
      <h2 id="songs-heading" className="border-b border-white/10 px-5 py-4 text-lg font-medium">
        Catalog songs <span className="text-white/50 tabular-nums">{songs.length}</span>
      </h2>
      {songs.length === 0 ? (
        <p className="px-5 py-4 text-white/60">No catalog songs credit this author.</p>
      ) : (
        <ul className="divide-y divide-white/10">
          {songs.map((song) => {
            const content = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{song.title}</span>
                  <span className="block truncate text-sm text-white/60">
                    {[WRITER_ROLE_LABEL[song.role], song.originalArtist, song.year].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {song.status !== 'published' && <Badge tone={CATALOG_STATUS[song.status].tone}>{CATALOG_STATUS[song.status].label}</Badge>}
              </>
            )
            return (
              <li key={song.id}>
                {linked ? (
                  <Link to={`/admin/catalog/${song.id}`} className={`${row} transition hover:bg-white/5`}>
                    {content}
                  </Link>
                ) : (
                  <div className={row}>{content}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
