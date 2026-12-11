import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Dialog, IconButton } from '@setlist/design-system'
import {
  liveConductorsQueryOptions,
  liveSyncQueryOptions,
  useLiveSyncStream,
  useSetLivePosition,
  useStartLiveSync,
  useStopLiveSync,
} from '../api/live-sync'
import { can, type SetlistItem, setlistQueryOptions, useResetLive, useUpdateItem } from '../api/setlists'
import { writerNames } from '../api/writers'
import { ChordChart } from '../components/ChordChart'
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CoffeeIcon, NoteIcon, SkipIcon, StarIcon, UndoIcon, XIcon } from '../components/icons'
import { PageError, PageLoading } from '../components/QueryStates'
import { errorMessage } from '../lib/errors'
import { itemTitle, songNumbers } from '../components/setlist/item-utils'
import { formatDuration, formatLength, semitonesBetween, transposeKey } from '../lib/music'
import { useConfirm } from '../lib/use-confirm'
import { useAuthStore } from '../stores/auth-store'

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

/**
 * An owner who switched sync off keeps it off for this setlist until they
 * close the browser tab, so reloading live view doesn't turn it back on.
 */
const syncOffKey = (setlistId: string) => `live-sync-off:${setlistId}`
const syncTurnedOff = (setlistId: string) => sessionStorage.getItem(syncOffKey(setlistId)) === '1'
function rememberSyncOff(setlistId: string, off: boolean) {
  if (off) sessionStorage.setItem(syncOffKey(setlistId), '1')
  else sessionStorage.removeItem(syncOffKey(setlistId))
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
  const confirm = useConfirm()
  const [index, setIndex] = useState<number | null>(null)
  const [showChart, setShowChart] = useState(true)
  useWakeLock()

  // Sync to conductor: while it's on, everyone follows the conductor's position.
  const me = useAuthStore((s) => s.user)
  const sync = useQuery(liveSyncQueryOptions(setlistId))
  const syncConnected = useLiveSyncStream(setlistId)
  const startSync = useStartLiveSync(setlistId)
  const stopSync = useStopLiveSync(setlistId)
  const setPosition = useSetLivePosition(setlistId)
  const sendPosition = setPosition.mutate
  // Followers can look around on their own, then come back.
  const [following, setFollowing] = useState(true)
  const [handingOver, setHandingOver] = useState(false)

  // Sets and the encore head the songs after them; they're not stops, so
  // Previous/Next, Played and the conductor go from song to song.
  const allItems = useMemo(() => query.data?.items ?? [], [query.data])
  const items = useMemo(() => allItems.filter((i) => !isMarker(i)), [allItems])
  const sections = useMemo(() => sectionsOf(allItems), [allItems])
  const syncState = sync.data
  const syncOn = !!syncState?.active
  const conducting = syncOn && !!me && syncState?.conductor?.id === me.id
  const syncIndex = syncOn && syncState?.currentItemId ? items.findIndex((i) => i.id === syncState.currentItemId) : -1
  const followingNow = syncOn && !conducting && following
  const current = followingNow && syncIndex >= 0 ? syncIndex : (index ?? resumeIndex(items))
  const count = items.length

  // While following, your own position tracks the conductor's, so you stay on
  // that song when following ends (sync turned off, or you're handed the baton).
  // Adjusted during render when the conductor moves, not in an effect.
  const [syncedTo, setSyncedTo] = useState<number | null>(null)
  if (followingNow && syncIndex >= 0 && syncIndex !== syncedTo) {
    setSyncedTo(syncIndex)
    setIndex(syncIndex)
  }

  const go = useCallback(
    (to: number) => {
      const target = Math.min(Math.max(to, 0), Math.max(count - 1, 0))
      setIndex(target)
      const id = items[target]?.id
      if (conducting && id) sendPosition(id)
      // A follower moving on their own stops following until they come back.
      else if (syncOn) setFollowing(false)
    },
    [count, items, conducting, syncOn, sendPosition],
  )

  const editable = can(query.data?.myRole, 'editor')
  const isOwner = query.data?.myRole === 'owner'
  const item = items[current]

  // You conduct; everyone jumps to where you are now.
  const startConducting = useCallback(() => {
    startSync.mutate(undefined, {
      onSuccess: () => {
        const id = items[current]?.id
        if (id) sendPosition(id)
      },
    })
  }, [startSync, items, current, sendPosition])

  // Sync is on by default: an owner opening live view starts conducting, unless
  // it's already running (then they follow) or they turned it off this session.
  const autoStarted = useRef(false)
  const startSyncPending = startSync.isPending
  useEffect(() => {
    if (autoStarted.current || !isOwner || !query.isSuccess || !sync.isSuccess || sync.data.active || startSyncPending) return
    if (syncTurnedOff(setlistId)) return
    autoStarted.current = true
    startConducting()
  }, [isOwner, query.isSuccess, sync.isSuccess, sync.data, startSyncPending, setlistId, startConducting])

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

  return (
    <LiveFrame>
      {/* Everything on stage is up here, so the chart below gets the whole screen. */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-6">
        <Link to={`/setlists/${setlist.id}`} aria-label="Exit live mode" className="grid size-10 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
          <XIcon />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{setlist.name}</div>
          <div className="flex min-w-0 items-center gap-1.5 text-sm text-white/55 tabular-nums">
            <span className="shrink-0">
              {played}/{songTotal} played
            </span>
            {next && (
              <>
                <span aria-hidden>·</span>
                {item?.type === 'song' && item.transition === 'segue' ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ember/20 px-2 font-semibold text-[#ffc2ad]">
                    <ArrowRightIcon size={14} /> Segue into
                  </span>
                ) : item?.type === 'song' && item.transition === 'pause' ? (
                  <span className="shrink-0 rounded-full bg-white/10 px-2">Pause, then</span>
                ) : (
                  <span className="shrink-0">Next:</span>
                )}
                <span className="truncate font-medium text-white/85">
                  {itemTitle(next)}
                  {next.type === 'song' && next.effective.key && <span className="font-normal text-white/55"> · {next.effective.key}</span>}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Stage controls: beside the title when there's room, a full row under it on narrow phones. */}
        <div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
          <IconButton label="Previous" onClick={() => go(current - 1)} disabled={current === 0}>
            <ChevronLeftIcon size={20} />
          </IconButton>
          {item?.type === 'song' && editable && (!syncOn || conducting) ? (
            <>
              <button type="button" onClick={() => mark('skipped')} className="flex h-10 items-center gap-1.5 rounded-full border border-white/25 px-4 text-sm font-medium text-white/80 transition hover:bg-white/10">
                <SkipIcon size={16} /> Skip
              </button>
              <button type="button" onClick={() => mark('played')} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold whitespace-nowrap text-ink transition active:scale-[0.98] sm:flex-none lg:w-[300px]">
                <CheckIcon size={16} /> Played{next ? ', next' : ''}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => go(current + 1)}
              disabled={current >= count - 1}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-40 sm:flex-none lg:w-[300px]"
            >
              Next <ChevronRightIcon size={16} />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-pressed={showChart}
            onClick={() => setShowChart((v) => !v)}
            className={['h-10 rounded-full px-4 text-sm font-medium transition', showChart ? 'bg-white text-ink' : 'bg-white/10 text-white/80'].join(' ')}
          >
            Chart
          </button>
          {isOwner && (
            <button
              type="button"
              role="switch"
              aria-checked={syncOn}
              disabled={startSync.isPending || stopSync.isPending}
              onClick={() => {
                if (syncOn) {
                  stopSync.mutate()
                  rememberSyncOff(setlistId, true)
                } else {
                  rememberSyncOff(setlistId, false)
                  startConducting()
                }
              }}
              className="flex h-10 items-center gap-2 rounded-full bg-white/10 pr-4 pl-1.5 text-sm font-medium text-white/85 transition hover:bg-white/15 disabled:opacity-50"
            >
              <span aria-hidden className={['relative h-7 w-12 rounded-full transition', syncOn ? 'bg-violet' : 'bg-white/20'].join(' ')}>
                <span className={['absolute top-1 size-5 rounded-full bg-white shadow transition-all', syncOn ? 'left-6' : 'left-1'].join(' ')} />
              </span>
              Sync to conductor
            </button>
          )}
          {editable && (
            <IconButton
              label="Reset played songs"
              disabled={reset.isPending}
              onClick={async () => {
                const ok = await confirm({
                  title: 'Reset played songs?',
                  description: 'Every song goes back to not played yet, so you can run the show again.',
                  confirmLabel: 'Reset',
                  tone: 'default',
                })
                if (ok) reset.mutate(undefined, { onSuccess: () => setIndex(0) })
              }}
            >
              <UndoIcon />
            </IconButton>
          )}
        </div>
      </header>

      {syncOn && (
        <SyncBar
          conductorName={syncState?.conductor?.displayName ?? 'The conductor'}
          conducting={conducting}
          following={followingNow}
          connected={syncConnected}
          canHandOver={isOwner}
          onBack={() => {
            setFollowing(true)
            if (syncIndex >= 0) setIndex(syncIndex)
          }}
          onHandOver={() => setHandingOver(true)}
        />
      )}
      {handingOver && syncOn && (
        <HandOverDialog
          setlistId={setlistId}
          conductorId={syncState?.conductor?.id ?? null}
          meId={me?.id ?? null}
          onTookBack={() => {
            // Everyone jumps to where you are now.
            const id = items[current]?.id
            if (id) sendPosition(id)
          }}
          onClose={() => setHandingOver(false)}
        />
      )}

      {/* Portrait: tiles in a row above the song. Landscape (laptops, desktops, phones sideways): a column on the left. */}
      <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
        <SongTiles items={allItems} currentId={item?.id} numbers={numbers} onSelect={(id) => go(items.findIndex((i) => i.id === id))} />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {(update.error ?? startSync.error ?? stopSync.error ?? setPosition.error) && (
            <Alert className="mx-4 mt-3 sm:mx-6">
              Couldn’t save: {errorMessage(update.error ?? startSync.error ?? stopSync.error ?? setPosition.error)}
            </Alert>
          )}

          <main className="flex-1 overflow-y-auto px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-10 sm:pb-[max(2.5rem,env(safe-area-inset-bottom))]">
            {item ? (
              <CurrentItem
                item={item}
                number={numbers.get(item.id)}
                section={sections.get(item.id)}
                showChart={showChart}
                onKeyChange={item.type === 'song' && editable && (!syncOn || conducting) ? (key) => update.mutate({ itemId: item.id, key }) : undefined}
              />
            ) : <p className="text-white/60">This setlist is empty.</p>}
          </main>
        </div>
      </div>

    </LiveFrame>
  )
}

/** Set dividers and the encore: headings for the songs after them, not stops. */
const isMarker = (item: SetlistItem) => item.type === 'set_divider' || item.type === 'encore'

type Section = { name: string; encore: boolean }

/** The set (or encore) each item is in: the last set divider or encore before it. */
function sectionsOf(items: SetlistItem[]): Map<string, Section> {
  const sections = new Map<string, Section>()
  let section: Section | null = null
  for (const item of items) {
    if (isMarker(item)) section = { name: itemTitle(item), encore: item.type === 'encore' }
    else if (section) sections.set(item.id, section)
  }
  return sections
}

/**
 * The running order as a row of tiles, scrolling sideways from the left: a
 * song's title and writers (or the label of a break or note), grouped under
 * their set or the encore. Tap a tile to show it; the current one is
 * highlighted and kept in view. Set and encore names are headings only.
 */
function SongTiles({
  items,
  currentId,
  numbers,
  onSelect,
}: {
  items: SetlistItem[]
  currentId: string | undefined
  numbers: Map<string, number>
  onSelect: (itemId: string) => void
}) {
  const tiles = useRef(new Map<string, HTMLButtonElement>())
  // Follow the current item, but only when it changes (not on every 15 s refetch).
  useEffect(() => {
    if (currentId) tiles.current.get(currentId)?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  }, [currentId])

  if (!items.length) return null

  // Each set divider or encore starts a group holding the items after it, up to the next one.
  const groups: { marker: SetlistItem | null; members: SetlistItem[] }[] = []
  for (const it of items) {
    if (isMarker(it)) groups.push({ marker: it, members: [] })
    else {
      if (!groups.length) groups.push({ marker: null, members: [] })
      groups[groups.length - 1].members.push(it)
    }
  }
  const register = (id: string) => (el: HTMLButtonElement | null) => {
    if (el) tiles.current.set(id, el)
    else tiles.current.delete(id)
  }

  const tile = (it: SetlistItem) => {
    const active = it.id === currentId
    const song = it.type === 'song'
    const credit = it.song ? writerNames(it.song.writers) || it.song.artist : null
    return (
      <button
        key={it.id}
        ref={register(it.id)}
        type="button"
        aria-current={active ? 'step' : undefined}
        aria-label={`Go to ${itemTitle(it)}`}
        onClick={() => onSelect(it.id)}
        className={[
          'shrink-0 snap-start rounded-2xl border px-3 py-2 text-left transition',
          song ? 'w-40 sm:w-48' : 'max-w-40',
          'landscape:w-full landscape:max-w-none',
          active
            ? 'border-white bg-white text-ink shadow-lg shadow-violet/20'
            : song
              ? 'border-white/10 bg-white/[0.06] hover:bg-white/10'
              : 'border-white/5 bg-transparent text-white/50 hover:bg-white/5',
          !active && it.liveStatus === 'skipped' ? 'opacity-50' : '',
        ].join(' ')}
      >
        <div className="flex items-center gap-1.5 text-xs tabular-nums">
          {song ? (
            <span className={active ? 'text-ink/60' : 'text-white/45'}>#{numbers.get(it.id)}</span>
          ) : (
            <span className={['tracking-wider uppercase', active ? 'text-ink/60' : 'text-white/40'].join(' ')}>
              {it.type}
            </span>
          )}
          {it.liveStatus === 'played' && <CheckIcon size={12} className="text-violet" />}
          {it.liveStatus === 'skipped' && <span className={active ? 'text-ink/50' : 'text-white/40'}>skipped</span>}
        </div>
        <div className={['truncate font-medium', it.liveStatus === 'skipped' ? 'line-through' : ''].join(' ')}>{itemTitle(it)}</div>
        {song && (
          <div className={['truncate text-xs', active ? 'text-ink/60' : 'text-white/50'].join(' ')}>{credit || ' '}</div>
        )}
      </button>
    )
  }

  // Without sets or an encore there's nothing to group: just the tiles.
  if (!groups.some((g) => g.marker)) {
    return (
      <nav aria-label="Running order" className={`${RAIL} gap-2`}>
        {items.map(tile)}
      </nav>
    )
  }

  return (
    <nav aria-label="Running order" className={`${RAIL} items-stretch gap-3`}>
      {groups.map((g) => {
        const encore = g.marker?.type === 'encore'
        return (
          <section
            key={g.marker?.id ?? 'before-first-set'}
            aria-label={g.marker ? itemTitle(g.marker) : 'Before the first set'}
            className={[
              'flex shrink-0 snap-start flex-col gap-1.5 rounded-2xl border p-1.5 landscape:w-full',
              encore ? 'border-gold/25 bg-gold/[0.04]' : 'border-white/10 bg-white/[0.02]',
            ].join(' ')}
          >
            {g.marker ? (
              <h2 className={['flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold tracking-wider uppercase', encore ? 'text-gold' : 'text-white/55'].join(' ')}>
                {encore && <StarIcon size={12} />}
                {itemTitle(g.marker)}
                <span className="font-normal tracking-normal text-white/35 normal-case">
                  {plural(g.members.filter((m) => m.type === 'song').length, 'song')}
                </span>
              </h2>
            ) : (
              // Songs before the first set: no name, just the same height so the tiles line up.
              <span aria-hidden className="h-5" />
            )}
            {g.members.length > 0 ? (
              <div className="flex gap-2 landscape:flex-col">{g.members.map(tile)}</div>
            ) : (
              <p className="px-2.5 pb-1 text-xs text-white/40">No songs yet</p>
            )}
          </section>
        )
      })}
    </nav>
  )
}

/**
 * The running order's scroller: a row scrolling sideways in portrait, a column
 * on the left scrolling down in landscape.
 */
const RAIL = [
  'flex snap-x overflow-x-auto scroll-px-4 px-4 pt-3 pb-1 sm:scroll-px-6 sm:px-6 [scrollbar-width:thin]',
  'landscape:w-56 landscape:shrink-0 landscape:snap-y landscape:flex-col landscape:overflow-x-hidden landscape:overflow-y-auto',
  'landscape:scroll-py-3 landscape:border-r landscape:border-white/10 landscape:px-3 landscape:py-3 lg:landscape:w-72',
].join(' ')

/** "1 song", "3 songs". */
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Shown while "Sync to conductor" is on: who's conducting, and whether you're
 * following them or looking around on your own.
 */
function SyncBar({
  conductorName,
  conducting,
  following,
  connected,
  canHandOver,
  onBack,
  onHandOver,
}: {
  conductorName: string
  conducting: boolean
  following: boolean
  connected: boolean
  canHandOver: boolean
  onBack: () => void
  onHandOver: () => void
}) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-violet/30 bg-violet/15 px-4 py-2 text-sm sm:px-6">
      <span className="flex items-center gap-2 font-medium">
        <span aria-hidden className={['size-2 rounded-full', connected ? 'animate-pulse bg-violet' : 'bg-gold'].join(' ')} />
        {conducting ? 'You’re conducting: everyone follows you' : following ? `Following ${conductorName}` : `Looking around on your own · ${conductorName} is conducting`}
      </span>
      {!connected && <span className="text-xs font-medium text-gold">Reconnecting… your screen may be behind</span>}
      {!conducting && !following && (
        <button type="button" onClick={onBack} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink">
          Back to {conductorName}
        </button>
      )}
      {canHandOver && (
        <button type="button" onClick={onHandOver} className="ml-auto text-xs font-medium text-white/80 underline-offset-2 hover:underline">
          {conducting ? 'Hand over' : 'Change conductor'}
        </button>
      )}
    </div>
  )
}

/** Owner: pick who conducts (someone who can edit the setlist), or take it back. */
function HandOverDialog({
  setlistId,
  conductorId,
  meId,
  onTookBack,
  onClose,
}: {
  setlistId: string
  conductorId: string | null
  meId: string | null
  onTookBack: () => void
  onClose: () => void
}) {
  const people = useQuery(liveConductorsQueryOptions(setlistId))
  const start = useStartLiveSync(setlistId)
  const confirm = useConfirm()

  async function handTo(id: string, name: string) {
    const self = id === meId
    const ok = await confirm({
      title: self ? 'Take back conducting?' : `Hand conducting to ${name}?`,
      description: self ? 'Everyone’s screen follows you again.' : `Everyone’s screen, yours included, follows ${name} from now on. You can take it back any time.`,
      confirmLabel: self ? 'Conduct' : 'Hand over',
      tone: 'default',
    })
    if (ok) {
      start.mutate(self ? undefined : id, {
        onSuccess: () => {
          if (self) onTookBack()
          onClose()
        },
      })
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Who conducts?"
      description="Everyone in live view follows the conductor. Only people who can edit this setlist can conduct."
      footer={<Button variant="outline" onClick={onClose}>Cancel</Button>}
    >
      {start.error && <Alert className="mb-4">{errorMessage(start.error)}</Alert>}
      {people.isError ? (
        <Alert>{errorMessage(people.error)}</Alert>
      ) : people.isPending ? (
        <p className="py-4 text-center text-white/60" role="status">Loading…</p>
      ) : (
        <ul className="divide-y divide-white/10 rounded-2xl border border-white/10">
          {people.data.map((p) => {
            const isConductor = p.id === conductorId
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 truncate font-medium">
                  {p.displayName}
                  {p.id === meId && <span className="text-white/50"> (you)</span>}
                </span>
                {isConductor ? (
                  <span className="text-sm text-violet">Conducting</span>
                ) : (
                  <Button size="xs" variant="outline" disabled={start.isPending} onClick={() => handTo(p.id, p.displayName)}>
                    {p.id === meId ? 'Take back' : 'Hand over'}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}

function LiveFrame({ children }: { children: React.ReactNode }) {
  return <div className="flex h-dvh flex-col bg-[#0d0620] text-white">{children}</div>
}

function CurrentItem({
  item,
  number,
  section,
  showChart,
  onKeyChange,
}: {
  item: SetlistItem
  number?: number
  section?: Section
  showChart: boolean
  /** Lets whoever runs the show change the key on the spot; null goes back to the song's key. */
  onKeyChange?: (key: string | null) => void
}) {
  // Which set (or the encore) this is in, above the title.
  const sectionLabel = section && (
    <span className={['inline-flex items-center gap-1.5 font-semibold tracking-[0.2em] uppercase', section.encore ? 'text-gold' : 'text-violet'].join(' ')}>
      {section.encore && <StarIcon size={16} />}
      {section.name}
    </span>
  )
  if (item.type !== 'song') {
    const icon =
      item.type === 'break' ? <CoffeeIcon size={40} /> : item.type === 'note' ? <NoteIcon size={40} /> : null
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        {sectionLabel && <div className="text-base">{sectionLabel}</div>}
        {icon && <div className="text-white/60">{icon}</div>}
        <div className={['font-medium tracking-tight', item.type === 'note' ? 'text-3xl italic sm:text-5xl' : 'text-5xl sm:text-7xl'].join(' ')}>{itemTitle(item)}</div>
        {item.type === 'break' && item.durationSec != null && <div className="text-2xl text-white/60">{formatLength(item.durationSec)}</div>}
        {item.notes && <p className="max-w-xl text-xl text-white/70">{item.notes}</p>}
      </div>
    )
  }

  const e = item.effective
  const chips = [
    e.bpm && { label: 'BPM', value: e.bpm },
    e.capo ? { label: 'Capo', value: e.capo, strong: true } : null,
    e.tuning && e.tuning.toLowerCase() !== 'standard' && { label: 'Tuning', value: e.tuning, strong: true },
    e.durationSec != null && { label: 'Length', value: formatDuration(e.durationSec) },
  ].filter(Boolean) as { label: string; value: string | number; strong?: boolean }[]

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 text-lg text-white/50 tabular-nums">
        {sectionLabel}
        <span>#{number}</span>
      </div>
      <h1 className={['text-5xl leading-[1.05] font-semibold tracking-tight sm:text-7xl', item.liveStatus === 'skipped' ? 'text-white/40 line-through' : ''].join(' ')}>{e.title}</h1>
      {item.song?.artist && <div className="mt-2 text-xl text-white/55">{item.song.artist}</div>}

      {(chips.length > 0 || e.key) && (
        <dl className="mt-6 flex flex-wrap gap-3">
          {e.key && <KeyChip value={e.key} songKey={item.song?.key ?? null} onChange={onKeyChange} />}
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

/**
 * The key, large. With `onChange` (whoever runs the show), − and + move it a
 * semitone for this setlist, and the song's own key is one tap away; every open
 * live view follows.
 */
function KeyChip({ value, songKey, onChange }: { value: string; songKey: string | null; onChange?: (key: string | null) => void }) {
  const shift = songKey ? semitonesBetween(songKey, value) : 0
  const step = 'grid size-11 place-items-center rounded-full text-2xl font-medium text-white/85 transition hover:bg-white/15 active:scale-95'
  const set = (key: string) => onChange?.(key === songKey ? null : key)
  return (
    <div className="flex items-center gap-1 rounded-2xl border border-gold/40 bg-gold/10 py-2 pr-2 pl-4">
      <div>
        <dt className="text-xs tracking-wider text-white/55 uppercase">
          Key{shift !== 0 && <span className="ml-1.5 normal-case tracking-normal text-gold">{shift > 0 ? `+${shift}` : shift}</span>}
        </dt>
        <dd className="min-w-14 text-3xl font-semibold tabular-nums" aria-live="polite">{value}</dd>
      </div>
      {onChange && (
        <div className="ml-2 flex items-center gap-1" role="group" aria-label="Change key">
          <button type="button" className={step} aria-label="Key down a semitone" onClick={() => set(transposeKey(value, -1))}>
            −
          </button>
          <button type="button" className={step} aria-label="Key up a semitone" onClick={() => set(transposeKey(value, 1))}>
            +
          </button>
          {songKey && shift !== 0 && (
            <button type="button" className="ml-1 rounded-full px-3 py-2 text-sm text-white/70 transition hover:bg-white/15" onClick={() => onChange(null)}>
              Back to {songKey}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
