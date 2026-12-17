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
import { SongTiles } from '../components/live/SongTiles'
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CoffeeIcon, NoteIcon, SkipIcon, StarIcon, UndoIcon, XIcon } from '../components/icons'
import { PageError, PageLoading } from '../components/QueryStates'
import { errorMessage } from '../lib/errors'
import { itemTitle, songNumbers } from '../components/setlist/item-utils'
import { formatDuration, formatLength, semitonesBetween, transposeKey } from '../lib/music'
import { useConfirm } from '../lib/use-confirm'
import { useWakeLock } from '../lib/use-wake-lock'
import { useAuthStore } from '../stores/auth-store'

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

/**
 * First item still to play, so reopening live mode resumes where the band is;
 * back to the first once every song is done.
 */
const resumeIndex = (items: SetlistItem[]) => {
  const lastDone = items.findLastIndex((i) => i.liveStatus !== 'planned')
  const songsLeft = items.slice(lastDone + 1).some((i) => i.type === 'song')
  return songsLeft ? lastDone + 1 : 0
}

export function LivePage() {
  const { setlistId = '' } = useParams()
  const query = useQuery({ ...setlistQueryOptions(setlistId), refetchInterval: 15_000 })
  const update = useUpdateItem(setlistId)
  const reset = useResetLive(setlistId)
  const confirm = useConfirm()
  const [index, setIndex] = useState<number | null>(null)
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
  // Sync stays on when the conductor just closes live view: nobody to follow then.
  const led = syncOn && !conducting && syncState?.conductorPresent !== false
  const followingNow = led && following
  // A conductor who reloads mid-show picks up where everyone is.
  const current = (followingNow || (conducting && index === null)) && syncIndex >= 0 ? syncIndex : (index ?? resumeIndex(items))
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
      else if (led) setFollowing(false)
    },
    [count, items, conducting, led, sendPosition],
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

  // Conducting with no position yet (just back in live view): everyone comes to you.
  const currentId = item?.id
  const needsPosition = conducting && !syncState?.currentItemId && !setPosition.isPending && !setPosition.isError
  useEffect(() => {
    if (needsPosition && currentId) sendPosition(currentId)
  }, [needsPosition, currentId, sendPosition])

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

  // Shown in the header or at the bottom, depending on the screen's orientation.
  const controls = (
    <>
      <IconButton label="Previous" onClick={() => go(current - 1)} disabled={current === 0} className="portrait:w-12 portrait:bg-white/10">
        <ChevronLeftIcon size={20} />
      </IconButton>
      {item?.type === 'song' && editable && !led ? (
        <>
          <button type="button" onClick={() => mark('skipped')} className="flex h-10 items-center gap-1.5 rounded-full border border-white/25 px-4 text-sm font-medium text-white/80 transition hover:bg-white/10">
            <SkipIcon size={16} /> Skip
          </button>
          <button type="button" onClick={() => mark('played')} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold whitespace-nowrap text-ink transition active:scale-[0.98] landscape:sm:flex-none landscape:lg:w-[300px]">
            <CheckIcon size={16} /> Played{next ? ', next' : ''}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => go(current + 1)}
          disabled={current >= count - 1}
          className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-40 landscape:sm:flex-none landscape:lg:w-[300px]"
        >
          Next <ChevronRightIcon size={16} />
        </button>
      )}
    </>
  )

  return (
    <LiveFrame>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-6">
        <Link to={`/setlists/${setlist.id}`} aria-label="Exit live mode" className="grid size-10 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
          <XIcon />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{setlist.name}</div>
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden text-sm whitespace-nowrap text-white/55 tabular-nums">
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

        {/* Landscape: the controls are up here, beside the title. */}
        <div className="flex items-center gap-2 portrait:hidden">{controls}</div>

        <div className="flex shrink-0 items-center gap-2">
          {isOwner && (
            <button
              type="button"
              role="switch"
              aria-label="Sync to conductor"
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
              {/* Short on phones, so the setlist's name fits beside it. */}
              <span className="sm:hidden landscape:hidden">Sync</span>
              <span className="hidden sm:inline landscape:inline">Sync to conductor</span>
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
          conductorHere={led}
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
        <SongTiles
          items={allItems.map((it) => ({ id: it.id, type: it.type, title: itemTitle(it), credit: it.song ? writerNames(it.song.writers) || it.song.artist : null, liveStatus: it.liveStatus }))}
          currentId={item?.id}
          onSelect={(id) => go(items.findIndex((i) => i.id === id))}
        />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {(update.error ?? startSync.error ?? stopSync.error ?? setPosition.error) && (
            <Alert className="mx-4 mt-3 sm:mx-6">
              Couldn’t save: {errorMessage(update.error ?? startSync.error ?? stopSync.error ?? setPosition.error)}
            </Alert>
          )}

          <main className="flex-1 overflow-y-auto px-4 pt-6 pb-6 sm:px-8 sm:pt-10 sm:pb-10 landscape:pb-[max(1.5rem,env(safe-area-inset-bottom))] landscape:sm:pb-[max(2.5rem,env(safe-area-inset-bottom))]">
            {item ? (
              <CurrentItem
                item={item}
                number={numbers.get(item.id)}
                section={sections.get(item.id)}
                onKeyChange={item.type === 'song' && editable && !led ? (key) => update.mutate({ itemId: item.id, key }) : undefined}
              />
            ) : <p className="text-white/60">This setlist is empty.</p>}
          </main>
        </div>
      </div>

      {/* Portrait (phones): the controls are at the bottom, in reach of a thumb. */}
      <div className="flex shrink-0 items-center gap-2 border-t border-white/10 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 landscape:hidden">{controls}</div>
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
 * Shown while "Sync to conductor" is on: who's conducting, and whether you're
 * following them or looking around on your own.
 */
function SyncBar({
  conductorName,
  conducting,
  conductorHere,
  following,
  connected,
  canHandOver,
  onBack,
  onHandOver,
}: {
  conductorName: string
  conducting: boolean
  /** Someone else is conducting and has live view open. */
  conductorHere: boolean
  following: boolean
  connected: boolean
  canHandOver: boolean
  onBack: () => void
  onHandOver: () => void
}) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-violet/30 bg-violet/15 px-3 py-1 text-xs sm:gap-x-3 sm:px-6 sm:py-1.5 sm:text-sm">
      <span className="flex items-center gap-2 font-medium">
        <span aria-hidden className={['size-2 rounded-full', connected ? 'animate-pulse bg-violet' : 'bg-gold'].join(' ')} />
        {conducting ? 'You’re conducting: everyone follows you' : !conductorHere ? `${conductorName} isn’t in live view: move on your own` : following ? `Following ${conductorName}` : `Looking around on your own · ${conductorName} is conducting`}
      </span>
      {!connected && <span className="text-xs font-medium text-gold">Reconnecting… your screen may be behind</span>}
      {conductorHere && !following && (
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
  onKeyChange,
}: {
  item: SetlistItem
  number?: number
  section?: Section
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
      <h1 className={['text-[26px] leading-[1.15] font-semibold tracking-tight sm:text-7xl sm:leading-[1.05]', item.liveStatus === 'skipped' ? 'text-white/40 line-through' : ''].join(' ')}>{e.title}</h1>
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

      {item.song?.chart && (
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
