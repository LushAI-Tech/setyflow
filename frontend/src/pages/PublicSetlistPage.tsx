import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Logo } from '@setlist/design-system'
import { type PublicItem, type PublicSetlist as PublicSetlistData, publicSetlistQueryOptions } from '../api/public-setlists'
import { ChordChart } from '../components/ChordChart'
import { ChevronDownIcon, CoffeeIcon, NoteIcon, PlayIcon, PrintIcon, StarIcon } from '../components/icons'
import { printablePublic } from '../components/setlist/printable'
import { SetlistPrint } from '../components/setlist/SetlistPrint'
import { ApiError } from '../lib/api'
import { formatDuration, formatLength } from '../lib/music'
import { formatEventDate } from '../lib/setlist-format'
import { usePrintSheet } from '../lib/use-print-sheet'

/**
 * A setlist opened from its public link: the running order, keys and charts,
 * read-only, for anyone (no sign-in). Built for a phone at the gig.
 */
export function PublicSetlistPage() {
  const { token = '' } = useParams()
  const query = useQuery(publicSetlistQueryOptions(token))

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-ink text-white">
      {/* Links are secret: keep them out of search results (React puts this in <head>). */}
      <meta name="robots" content="noindex" />
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(139,108,255,0.28),transparent_65%)]" />
      <header className="relative mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
        <Link to="/" aria-label="Setyflow">
          <Logo />
        </Link>
        <Badge>Read-only</Badge>
      </header>
      <main className="relative mx-auto max-w-3xl px-4 pt-6 pb-20 sm:px-6">
        {query.isPending ? (
          <p className="py-16 text-center text-white/60" role="status">
            Loading…
          </p>
        ) : query.isError ? (
          <div className="py-16 text-center">
            <h1 className="text-2xl font-semibold">
              {query.error instanceof ApiError && query.error.status === 404 ? 'This link doesn’t work anymore' : 'Couldn’t open this setlist'}
            </h1>
            <p className="mt-2 text-white/60">
              {query.error instanceof ApiError && query.error.status === 404
                ? 'The owner may have turned it off or made a new one. Ask them for the current link.'
                : 'Check your connection and try again.'}
            </p>
          </div>
        ) : (
          <PublicSetlist setlist={query.data} />
        )}
      </main>
    </div>
  )
}

function PublicSetlist({ setlist }: { setlist: PublicSetlistData }) {
  const date = setlist.eventDate ? formatEventDate(setlist.eventDate).long : null
  const sheet = usePrintSheet(setlist.name, () => setlist.items.map((i) => i.chart ?? '').join(''))
  const { totalDurationSec, songCount, unknownCount } = setlist.summary
  // Songs are numbered 1, 2, 3… skipping sets, breaks and notes.
  const numbers = setlist.items.reduce<number[]>((acc, item, i) => [...acc, (acc[i - 1] ?? 0) + (item.type === 'song' ? 1 : 0)], [])

  return (
    <>
      {setlist.band && <div className="mb-2 text-sm font-medium tracking-wider text-violet uppercase">{setlist.band.name}</div>}
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{setlist.name}</h1>
      {(date || setlist.venue) && <p className="mt-2 text-lg text-white/65">{[date, setlist.venue].filter(Boolean).join(' · ')}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Link
          to="live"
          relative="path"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-ink transition hover:bg-white/90"
        >
          <PlayIcon size={16} /> Live view
        </Link>
        {setlist.items.length > 0 && (
          <Button variant="outline" className="h-11" icon={<PrintIcon size={16} />} onClick={() => void sheet.print()}>
            Print
          </Button>
        )}
      </div>
      <p className="mt-4 text-sm text-white/55 tabular-nums">
        {songCount} {songCount === 1 ? 'song' : 'songs'}
        {totalDurationSec > 0 && ` · ${formatLength(totalDurationSec)}`}
        {unknownCount > 0 && ` + ${unknownCount} without a length`}
      </p>

      <ol className="mt-8 space-y-2">
        {setlist.items.map((item, i) => {
          if (item.type === 'set_divider' || item.type === 'encore') {
            return (
              <li key={i} className={['flex items-center gap-2 pt-5 pb-1 text-sm font-semibold tracking-wider uppercase', item.type === 'encore' ? 'text-gold' : 'text-white/55'].join(' ')}>
                {item.type === 'encore' && <StarIcon size={14} />}
                {item.title ?? (item.type === 'encore' ? 'Encore' : 'Set')}
              </li>
            )
          }
          if (item.type === 'break' || item.type === 'note') {
            return (
              <li key={i} className="flex items-center gap-3 rounded-2xl border border-dashed border-white/15 px-4 py-3 text-white/65">
                {item.type === 'break' ? <CoffeeIcon size={16} /> : <NoteIcon size={16} />}
                <span className={item.type === 'note' ? 'italic' : ''}>{item.title ?? (item.type === 'break' ? 'Break' : 'Note')}</span>
                {item.type === 'break' && item.durationSec != null && <span className="ml-auto text-sm tabular-nums">{formatLength(item.durationSec)}</span>}
              </li>
            )
          }
          return <SongRow key={i} item={item} number={numbers[i]} />
        })}
      </ol>

      <p className="mt-12 text-center text-sm text-white/45">
        Shared with Setyflow ·{' '}
        <Link to="/login" className="text-violet hover:underline">
          Sign in
        </Link>
      </p>
      {sheet.ready && <SetlistPrint setlist={printablePublic(setlist)} />}
    </>
  )
}

function SongRow({ item, number }: { item: PublicItem; number: number }) {
  const [open, setOpen] = useState(false)
  const chips = [
    item.key && `Key ${item.key}`,
    item.bpm && `${item.bpm} BPM`,
    item.capo ? `Capo ${item.capo}` : null,
    item.tuning && item.tuning.toLowerCase() !== 'standard' && item.tuning,
    item.durationSec != null && formatDuration(item.durationSec),
  ].filter(Boolean) as string[]

  return (
    <li className="rounded-2xl border border-white/10 bg-white/[0.04]">
      <div className="flex items-start gap-4 px-4 py-3">
        <span className="w-6 shrink-0 pt-0.5 text-right text-white/40 tabular-nums">{number}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{item.title ?? 'Untitled song'}</div>
          {(item.artist || item.writers.length > 0) && <div className="truncate text-sm text-white/55">{[item.writers.join(', '), item.artist].filter(Boolean).join(' · ')}</div>}
          {chips.length > 0 && <div className="mt-1 text-sm text-gold/90 tabular-nums">{chips.join(' · ')}</div>}
          {(item.leadVocal || item.notes) && (
            <div className="mt-1 space-y-0.5 text-sm text-white/70">
              {item.leadVocal && <p>🎤 {item.leadVocal}</p>}
              {item.notes && <p>{item.notes}</p>}
            </div>
          )}
        </div>
        {item.chart && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex shrink-0 items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 text-sm text-white/80 transition hover:bg-white/10"
          >
            Chart <ChevronDownIcon size={14} className={open ? 'rotate-180 transition' : 'transition'} />
          </button>
        )}
      </div>
      {open && item.chart && (
        <div className="border-t border-white/10 px-4 py-4 sm:pl-14">
          <ChordChart source={item.chart} fromKey={item.chartKey} toKey={item.key} />
        </div>
      )}
    </li>
  )
}
