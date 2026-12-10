import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, IconButton } from '@setlist/design-system'
import { can, type SetlistItem, setlistQueryOptions, useResetLive, useUpdateItem } from '../api/setlists'
import { ChordChart } from '../components/ChordChart'
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CoffeeIcon, NoteIcon, SkipIcon, StarIcon, UndoIcon, XIcon } from '../components/icons'
import { PageError, PageLoading } from '../components/QueryStates'
import { errorMessage } from '../lib/errors'
import { itemTitle, songNumbers } from '../components/setlist/item-utils'
import { formatDuration, formatLength } from '../lib/music'

/** Keeps the screen on while on stage, where supported. */
function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(
        (l) => (cancelled ? void l.release() : (lock = l)),
        () => {}, // denied (battery saver): the show goes on
      )
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [])
}

/** First item still to play, so reopening live mode resumes where the band is. */
const resumeIndex = (items: SetlistItem[]) => {
  const lastDone = items.findLastIndex((i) => i.liveStatus !== 'planned')
  return Math.min(Math.max(lastDone + 1, 0), Math.max(items.length - 1, 0))
}

export function LivePage() {
  const { setlistId = '' } = useParams()
  const query = useQuery({ ...setlistQueryOptions(setlistId), refetchInterval: 15_000 })
  const update = useUpdateItem(setlistId)
  const reset = useResetLive(setlistId)
  const [index, setIndex] = useState<number | null>(null)
  const [showChart, setShowChart] = useState(true)
  useWakeLock()

  const items = query.data?.items ?? []
  const current = index ?? resumeIndex(items)
  const count = items.length
  const go = useCallback((to: number) => setIndex(Math.min(Math.max(to, 0), Math.max(count - 1, 0))), [count])

  const editable = can(query.data?.myRole, 'editor')
  const item = items[current]

  const mark = useCallback(
    (liveStatus: 'played' | 'skipped') => {
      if (!item) return
      if (editable && item.type === 'song') update.mutate({ itemId: item.id, liveStatus })
      go(current + 1)
    },
    [item, editable, update, go, current],
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      // Page-turner pedals send arrows or PageUp/PageDown.
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        if (item?.type === 'song') mark('played')
        else go(current + 1)
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        go(current - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, mark, go, current])

  if (query.isPending) return <LiveFrame><PageLoading /></LiveFrame>
  if (query.isError) return <LiveFrame><PageError error={query.error} retry={() => query.refetch()} notFoundLabel="setlist" /></LiveFrame>
  const setlist = query.data

  const numbers = songNumbers(items)
  const songTotal = numbers.size
  const played = items.filter((i) => i.type === 'song' && i.liveStatus === 'played').length
  const next = items[current + 1]
  const afterEncore = items.findIndex((i) => i.type === 'encore')

  return (
    <LiveFrame>
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <Link to={`/setlists/${setlist.id}`} aria-label="Exit live mode" className="grid size-10 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
          <XIcon />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{setlist.name}</div>
          <div className="text-sm text-white/55 tabular-nums">
            {played} of {songTotal} songs played
            {afterEncore >= 0 && current > afterEncore && <span className="ml-2 text-gold">· Encore</span>}
          </div>
        </div>
        <button
          type="button"
          aria-pressed={showChart}
          onClick={() => setShowChart((v) => !v)}
          className={['rounded-full px-4 py-2 text-sm font-medium transition', showChart ? 'bg-white text-ink' : 'bg-white/10 text-white/80'].join(' ')}
        >
          Chart
        </button>
        {editable && (
          <IconButton
            label="Reset played songs"
            disabled={reset.isPending}
            onClick={() => {
              if (confirm('Mark every song as not played yet?')) reset.mutate(undefined, { onSuccess: () => setIndex(0) })
            }}
          >
            <UndoIcon />
          </IconButton>
        )}
      </header>

      {/* progress strip: one tick per item, tap to jump */}
      <nav aria-label="Running order" className="flex gap-0.5 px-4 pt-3 sm:px-6">
        {items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            aria-label={`Go to ${itemTitle(it)}`}
            aria-current={i === current ? 'step' : undefined}
            onClick={() => go(i)}
            className={[
              'h-1.5 flex-1 rounded-full transition',
              i === current ? 'bg-white' : it.liveStatus === 'played' ? 'bg-violet' : it.liveStatus === 'skipped' ? 'bg-white/30' : it.type === 'song' ? 'bg-white/15' : 'bg-white/5',
            ].join(' ')}
          />
        ))}
      </nav>

      {update.error && <Alert className="mx-4 mt-3 sm:mx-6">Couldn’t save: {errorMessage(update.error)}</Alert>}

      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-10">
        {item ? <CurrentItem item={item} number={numbers.get(item.id)} showChart={showChart} /> : <p className="text-white/60">This setlist is empty.</p>}
      </main>

      <footer className="border-t border-white/10 bg-ink/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-6">
        {next && (
          <div className="mb-3 flex items-center gap-2 text-white/70">
            {item?.type === 'song' && item.transition === 'segue' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ember/20 px-3 py-1 text-sm font-semibold text-[#ffc2ad]">
                <ArrowRightIcon size={16} /> Segue into
              </span>
            ) : item?.type === 'song' && item.transition === 'pause' ? (
              <span className="rounded-full bg-white/10 px-3 py-1 text-sm">Pause, then</span>
            ) : (
              <span className="text-sm tracking-wider text-white/50 uppercase">Next</span>
            )}
            <span className="truncate text-lg font-medium text-white">{itemTitle(next)}</span>
            {next.type === 'song' && next.effective.key && <span className="text-white/60">· {next.effective.key}</span>}
          </div>
        )}
        <div className="flex items-center gap-2">
          <IconButton label="Previous" onClick={() => go(current - 1)} disabled={current === 0} className="size-14!">
            <ChevronLeftIcon size={24} />
          </IconButton>
          {item?.type === 'song' && editable ? (
            <>
              <button type="button" onClick={() => mark('skipped')} className="flex h-14 items-center gap-2 rounded-full border border-white/25 px-5 font-medium text-white/80 transition hover:bg-white/10">
                <SkipIcon /> Skip
              </button>
              <button type="button" onClick={() => mark('played')} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white text-lg font-semibold text-ink transition active:scale-[0.98]">
                <CheckIcon /> Played{next ? ', next' : ''}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => go(current + 1)}
              disabled={current >= count - 1}
              className="flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white text-lg font-semibold text-ink transition active:scale-[0.98] disabled:opacity-40"
            >
              Next <ChevronRightIcon />
            </button>
          )}
        </div>
      </footer>
    </LiveFrame>
  )
}

function LiveFrame({ children }: { children: React.ReactNode }) {
  return <div className="flex h-dvh flex-col bg-[#0d0620] text-white">{children}</div>
}

function CurrentItem({ item, number, showChart }: { item: SetlistItem; number?: number; showChart: boolean }) {
  if (item.type !== 'song') {
    const icon =
      item.type === 'break' ? <CoffeeIcon size={40} /> : item.type === 'encore' ? <StarIcon size={40} className="text-gold" /> : item.type === 'note' ? <NoteIcon size={40} /> : null
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        {icon && <div className="text-white/60">{icon}</div>}
        <div className={['font-medium tracking-tight', item.type === 'note' ? 'text-3xl italic sm:text-5xl' : 'text-5xl sm:text-7xl'].join(' ')}>{itemTitle(item)}</div>
        {item.type === 'break' && item.durationSec != null && <div className="text-2xl text-white/60">{formatLength(item.durationSec)}</div>}
        {item.notes && <p className="max-w-xl text-xl text-white/70">{item.notes}</p>}
      </div>
    )
  }

  const e = item.effective
  const chips = [
    e.key && { label: 'Key', value: e.key, strong: true },
    e.bpm && { label: 'BPM', value: e.bpm },
    e.capo ? { label: 'Capo', value: e.capo, strong: true } : null,
    e.tuning && e.tuning.toLowerCase() !== 'standard' && { label: 'Tuning', value: e.tuning, strong: true },
    e.durationSec != null && { label: 'Length', value: formatDuration(e.durationSec) },
  ].filter(Boolean) as { label: string; value: string | number; strong?: boolean }[]

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-1 text-lg text-white/50 tabular-nums">#{number}</div>
      <h1 className={['text-5xl leading-[1.05] font-semibold tracking-tight sm:text-7xl', item.liveStatus === 'skipped' ? 'text-white/40 line-through' : ''].join(' ')}>{e.title}</h1>
      {item.song?.artist && <div className="mt-2 text-xl text-white/55">{item.song.artist}</div>}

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

      {showChart && item.song?.chart && (
        <div className="mt-8 border-t border-white/10 pt-6">
          <ChordChart source={item.song.chart} fromKey={item.song.key} toKey={e.key} size="lg" />
        </div>
      )}
    </div>
  )
}
