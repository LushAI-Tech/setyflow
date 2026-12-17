import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { IconButton } from '@setlist/design-system'
import { type PublicItem, publicSetlistQueryOptions } from '../api/public-setlists'
import { ChordChart } from '../components/ChordChart'
import { SongTiles } from '../components/live/SongTiles'
import { ChevronLeftIcon, ChevronRightIcon, CoffeeIcon, NoteIcon, StarIcon, XIcon } from '../components/icons'
import { apiUrl } from '../lib/api'
import { openEventStream } from '../lib/event-stream'
import { formatDuration, formatLength } from '../lib/music'
import { useWakeLock } from '../lib/use-wake-lock'

/** Sync as a public link sees it: where the conductor is, by position in the running order. */
interface PublicSync {
  active: boolean
  currentIndex: number | null
}

const isMarker = (i: PublicItem) => i.type === 'set_divider' || i.type === 'encore'

/**
 * Live view for a public link: one item at a time, full screen, read-only.
 * While the band syncs to a conductor it follows them; Previous/Next look
 * around on your own, and "Back to live" returns. With no conductor it starts
 * at the first song: songs marked played may be from an earlier run.
 */
export function PublicLiveViewPage() {
  const { slug, token = '' } = useParams()
  const query = useQuery({ ...publicSetlistQueryOptions(token), refetchInterval: 30_000 })
  const queryClient = useQueryClient()
  const [sync, setSync] = useState<PublicSync | null>(null)
  const [connected, setConnected] = useState(true)
  const [following, setFollowing] = useState(true)
  const [position, setPosition] = useState<number | null>(null)
  useWakeLock()

  useEffect(() => {
    if (!token) return
    return openEventStream(apiUrl(`/public/setlists/${encodeURIComponent(token)}/live/events`), {
      on: {
        sync: (data) => setSync(JSON.parse(data) as PublicSync),
        items: () => void queryClient.invalidateQueries({ queryKey: publicSetlistQueryOptions(token).queryKey }),
      },
      onStatus: (up) => {
        setConnected(up)
        // The server ends the stream when the link is turned off or replaced:
        // reloading then finds out at once (404) instead of at the next refresh.
        if (!up) void queryClient.invalidateQueries({ queryKey: publicSetlistQueryOptions(token).queryKey })
      },
      // Cookies aren't needed: the link is the key.
      create: (url) => new EventSource(url),
    })
  }, [token, queryClient])

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  // Stops are what can be on screen: songs, breaks and notes (sets and the encore head them).
  const stops = useMemo(() => items.flatMap((item, index) => (isMarker(item) ? [] : [index])), [items])
  const live = !!sync?.active && sync.currentIndex != null && stops.includes(sync.currentIndex)
  const followingNow = live && following
  const liveStop = followingNow ? stops.indexOf(sync!.currentIndex!) : null
  const current = liveStop ?? position ?? 0
  // While following, your own position tracks the conductor's, so you stay on
  // that song when they leave. Adjusted during render, not in an effect.
  if (liveStop != null && liveStop !== position) setPosition(liveStop)
  const itemIndex = stops[current]
  const item = itemIndex != null ? items[itemIndex] : undefined
  const next = stops[current + 1] != null ? items[stops[current + 1]] : undefined

  const go = (to: number) => {
    setPosition(Math.min(Math.max(to, 0), Math.max(stops.length - 1, 0)))
    // Moving on your own stops following until you come back.
    if (live) setFollowing(false)
  }
  // Keyboard and presentation clickers: → / ← (and Page keys, Space).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        go(current + 1)
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        go(current - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (query.isPending) {
    return (
      <Frame>
        <p className="m-auto text-white/60" role="status">
          Loading…
        </p>
      </Frame>
    )
  }
  if (query.isError) {
    return (
      <Frame>
        <div className="m-auto max-w-sm px-6 text-center">
          <h1 className="text-2xl font-semibold">This link doesn’t work anymore</h1>
          <p className="mt-2 text-white/60">The owner may have turned it off or made a new one. Ask them for the current link.</p>
        </div>
      </Frame>
    )
  }

  const setlist = query.data
  const songNumber = (index: number) => items.slice(0, index + 1).filter((i) => i.type === 'song').length
  const sectionOf = (index: number) => items.slice(0, index).findLast(isMarker)

  // Shown in the header or at the bottom, depending on the screen's orientation.
  const controls = (
    <>
      <IconButton label="Previous" onClick={() => go(current - 1)} disabled={current <= 0} className="portrait:w-12 portrait:bg-white/10">
        <ChevronLeftIcon size={20} />
      </IconButton>
      {live && !followingNow && (
        <button type="button" onClick={() => setFollowing(true)} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-violet px-4 text-sm font-semibold landscape:sm:flex-none">
          Back to live
        </button>
      )}
      <IconButton label="Next" onClick={() => go(current + 1)} disabled={current >= stops.length - 1} className="portrait:w-12 portrait:bg-white/10">
        <ChevronRightIcon size={20} />
      </IconButton>
    </>
  )

  return (
    <Frame>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-6">
        <Link to={slug ? `/s/${slug}/${token}` : `/s/${token}`} aria-label="Exit live view" className="grid size-10 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
          <XIcon />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{setlist.name}</span>
            {followingNow && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-violet/25 px-2 py-0.5 text-xs font-semibold text-white">
                <span className="size-1.5 animate-pulse rounded-full bg-[#ff6b6b]" aria-hidden /> Live
              </span>
            )}
          </div>
          <div className="truncate text-sm text-white/55">
            {next ? (
              <>
                Next: <span className="font-medium text-white/85">{titleOf(next)}</span>
                {next.type === 'song' && next.key && ` · ${next.key}`}
              </>
            ) : (
              'Last one'
            )}
          </div>
        </div>
        {/* Landscape: the controls are up here, beside the title. */}
        <div className="flex items-center gap-2 portrait:hidden">{controls}</div>
      </header>

      {!connected && live && <div className="bg-ember/20 px-4 py-1.5 text-center text-sm text-[#ffc2ad]">Reconnecting… your screen may be behind</div>}

      {/* Portrait: tiles in a row above the song. Landscape: a column on the left. */}
      <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
        <SongTiles
          items={items.map((it, i) => ({
            id: String(i),
            type: it.type,
            title: isMarker(it) ? (it.title ?? (it.type === 'encore' ? 'Encore' : 'Set')) : titleOf(it),
            credit: it.type === 'song' ? it.writers.join(', ') || it.artist : null,
            liveStatus: it.liveStatus,
          }))}
          currentId={itemIndex != null ? String(itemIndex) : undefined}
          onSelect={(id) => go(stops.indexOf(Number(id)))}
        />
        <main className="min-w-0 flex-1 overflow-y-auto px-4 pt-6 pb-6 sm:px-8 sm:pt-10 landscape:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {item ? <Current item={item} number={songNumber(itemIndex!)} section={sectionOf(itemIndex!)} /> : <p className="text-white/60">This setlist is empty.</p>}
        </main>
      </div>

      {/* Portrait (phones): the controls are at the bottom, in reach of a thumb. */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/10 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 landscape:hidden">{controls}</div>
    </Frame>
  )
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-[#0d0620] text-white">
      {/* Links are secret: keep them out of search results (React puts this in <head>). */}
      <meta name="robots" content="noindex" />
      {children}
    </div>
  )
}

function titleOf(item: PublicItem) {
  return item.title ?? (item.type === 'break' ? 'Break' : item.type === 'note' ? 'Note' : 'Untitled song')
}

function Current({ item, number, section }: { item: PublicItem; number: number; section?: PublicItem }) {
  const label = section && (
    <span className={['inline-flex items-center gap-1.5 font-semibold tracking-[0.2em] uppercase', section.type === 'encore' ? 'text-gold' : 'text-violet'].join(' ')}>
      {section.type === 'encore' && <StarIcon size={14} />}
      {section.title ?? (section.type === 'encore' ? 'Encore' : 'Set')}
    </span>
  )

  if (item.type !== 'song') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        {label && <div className="text-base">{label}</div>}
        <div className="text-white/60">{item.type === 'break' ? <CoffeeIcon size={32} /> : <NoteIcon size={32} />}</div>
        <div className={['font-medium tracking-tight', item.type === 'note' ? 'text-3xl italic sm:text-5xl' : 'text-5xl sm:text-7xl'].join(' ')}>{titleOf(item)}</div>
        {item.type === 'break' && item.durationSec != null && <div className="text-2xl text-white/60">{formatLength(item.durationSec)}</div>}
        {item.notes && <p className="max-w-xl text-xl text-white/70">{item.notes}</p>}
      </div>
    )
  }

  const chips = [
    item.key && { label: 'Key', value: item.key, strong: true },
    item.bpm && { label: 'BPM', value: item.bpm },
    item.capo ? { label: 'Capo', value: item.capo, strong: true } : null,
    item.tuning && item.tuning.toLowerCase() !== 'standard' && { label: 'Tuning', value: item.tuning, strong: true },
    item.durationSec != null && { label: 'Length', value: formatDuration(item.durationSec) },
  ].filter(Boolean) as { label: string; value: string | number; strong?: boolean }[]

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 text-lg text-white/50 tabular-nums">
        {label}
        <span>#{number}</span>
      </div>
      <h1 className={['text-[26px] leading-[1.15] font-semibold tracking-tight sm:text-7xl sm:leading-[1.05]', item.liveStatus === 'skipped' ? 'text-white/40 line-through' : ''].join(' ')}>{titleOf(item)}</h1>
      {item.artist && <div className="mt-2 text-xl text-white/55">{item.artist}</div>}
      {chips.length > 0 && (
        <dl className="mt-6 flex flex-wrap gap-3">
          {chips.map((c) => (
            <div key={c.label} className={['rounded-2xl border px-4 py-2', c.strong ? 'border-gold/40 bg-gold/10' : 'border-white/15 bg-white/5'].join(' ')}>
              <dt className="text-xs tracking-wider text-white/55 uppercase">{c.label}</dt>
              <dd className="text-3xl font-semibold tabular-nums">{c.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(item.leadVocal || item.notes) && (
        <div className="mt-6 space-y-2 text-2xl text-white/85">
          {item.leadVocal && <p>🎤 {item.leadVocal}</p>}
          {item.notes && <p className="rounded-2xl bg-white/10 px-4 py-3 text-xl">{item.notes}</p>}
        </div>
      )}
      {item.chart && (
        <div className="mt-8 border-t border-white/10 pt-6">
          <ChordChart source={item.chart} fromKey={item.chartKey} toKey={item.key} size="lg" />
        </div>
      )}
    </div>
  )
}
