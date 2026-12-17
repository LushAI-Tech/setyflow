import { createPortal } from 'react-dom'
import type { Transition } from '../../api/setlists'
import { writerNames } from '../../api/writers'
import { formatDuration, formatLength } from '../../lib/music'
import { formatEventDate } from '../../lib/setlist-format'
import { ChordChart } from '../ChordChart'
import { itemTitle, sectionLengths, songNumbers } from './item-utils'
import type { PrintableSetlist, PrintItem } from './printable'

const TRANSITION: Record<Transition, string | null> = {
  stop: null,
  segue: '→ Straight into the next song',
  pause: '‖ Pause after this song',
}

/** A song with the markers (dividers, breaks, notes) that come just before it. */
interface Part {
  markers: PrintItem[]
  song: PrintItem | null
}

function toParts(items: PrintItem[]): Part[] {
  const parts: Part[] = []
  let markers: PrintItem[] = []
  for (const item of items) {
    if (item.type === 'song') {
      parts.push({ markers, song: item })
      markers = []
    } else {
      markers.push(item)
    }
  }
  if (markers.length) parts.push({ markers, song: null })
  return parts
}

/**
 * The setlist on paper: the running order, then every chart in the key it's
 * played in, with dividers, breaks, notes and the encore where they fall. Each
 * chart starts a page. Only shows when printing, in place of the app (see
 * `.print-sheet` in index.css).
 */
export function SetlistPrint({ setlist }: { setlist: PrintableSetlist }) {
  const numbers = songNumbers(setlist.items)
  const sections = sectionLengths(setlist.items)
  const date = setlist.eventDate ? formatEventDate(setlist.eventDate).long : null
  const { songCount, totalDurationSec } = setlist.summary

  return createPortal(
    <div className="print-sheet font-sans text-[10.5pt] leading-snug">
      <header className="mb-5 border-b-2 border-white pb-3">
        <h1 className="text-[22pt] leading-tight font-semibold wrap-anywhere">{setlist.name}</h1>
        <p className="text-white/70">{[setlist.band?.name, date, setlist.venue].filter(Boolean).join(' · ')}</p>
        <p className="text-white/70">
          {songCount} {songCount === 1 ? 'song' : 'songs'}
          {totalDurationSec > 0 && ` · ${formatLength(totalDurationSec)}`}
        </p>
        {setlist.notes && <p className="mt-2 whitespace-pre-wrap">{setlist.notes}</p>}
      </header>

      <ol aria-label="Running order">
        {setlist.items.map((item) =>
          item.type === 'song' ? (
            <li key={item.id} className="flex break-inside-avoid items-baseline gap-3 border-b border-white/15 py-1">
              <span className="w-6 shrink-0 text-right text-white/60 tabular-nums">{numbers.get(item.id)}</span>
              <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                {itemTitle(item)}
                {item.transition === 'segue' && ' →'}
                {item.transition === 'pause' && ' ‖'}
              </span>
              <span className="w-10 shrink-0 font-semibold">{item.effective.key}</span>
              <span className="w-16 shrink-0 text-right tabular-nums">{item.effective.bpm != null && `${item.effective.bpm} bpm`}</span>
              <span className="w-12 shrink-0 text-right tabular-nums">{item.effective.durationSec != null && formatDuration(item.effective.durationSec)}</span>
            </li>
          ) : (
            <li key={item.id}>
              <Marker item={item} section={sections.get(item.id)} />
            </li>
          ),
        )}
      </ol>

      {toParts(setlist.items).map((part, i) => (
        // Songs without a chart don't take a page of their own, except the first, after the running order.
        <section key={part.song?.id ?? 'end'} className={i === 0 || part.song?.song?.chart ? 'break-before-page' : 'mt-8'}>
          {part.markers.map((m) => (
            <Marker key={m.id} item={m} section={sections.get(m.id)} />
          ))}
          {part.song && <PrintedSong item={part.song} number={numbers.get(part.song.id)} />}
        </section>
      ))}
    </div>,
    document.body,
  )
}

/** A set divider, encore, break or note. */
function Marker({ item, section }: { item: PrintItem; section?: { songs: number; durationSec: number } }) {
  const heading = item.type === 'set_divider' || item.type === 'encore'
  const details = heading
    ? section && section.songs > 0 && `${section.songs} ${section.songs === 1 ? 'song' : 'songs'}${section.durationSec ? ` · ${formatLength(section.durationSec)}` : ''}`
    : item.type === 'break' && item.durationSec != null && formatLength(item.durationSec)

  return (
    <div className={['break-inside-avoid', heading ? 'mt-4 mb-2 break-after-avoid border-b-2 border-violet pb-0.5' : 'my-2 rounded border border-dashed border-white/50 px-2.5 py-1'].join(' ')}>
      <div className="flex items-baseline justify-between gap-3">
        <span className={heading ? 'font-semibold tracking-[0.15em] text-violet uppercase' : 'wrap-anywhere whitespace-pre-wrap'}>
          {item.type === 'encore' && '★ '}
          {/* Says what it is, unless its title already does. */}
          {item.type === 'note' && item.title && <strong>Note: </strong>}
          {item.type === 'break' && !/break/i.test(itemTitle(item)) && <strong>Break: </strong>}
          {itemTitle(item)}
        </span>
        {details && <span className="shrink-0 text-[9pt] text-white/70 tabular-nums">{details}</span>}
      </div>
      {item.notes && <p className="whitespace-pre-wrap text-white/80">{item.notes}</p>}
    </div>
  )
}

function PrintedSong({ item, number }: { item: PrintItem; number?: number }) {
  const { song, effective: e } = item
  const credit = song && (writerNames(song.writers) || song.artist)
  const facts = [
    e.key && `Key ${e.key}`,
    e.capo && `Capo ${e.capo}`,
    e.bpm && `${e.bpm} BPM`,
    song?.timeSignature,
    e.durationSec != null && formatDuration(e.durationSec),
    e.tuning && e.tuning.toLowerCase() !== 'standard' && `Tuning ${e.tuning}`,
    item.leadVocal && `Lead: ${item.leadVocal}`,
  ].filter(Boolean)

  return (
    <article>
      <header className="mb-3 break-inside-avoid break-after-avoid border-b border-white/40 pb-2">
        <h2 className="text-[16pt] leading-tight font-semibold wrap-anywhere">
          <span className="text-white/60 tabular-nums">{number}.</span> {itemTitle(item)}
        </h2>
        {credit && <p className="text-white/70">{credit}</p>}
        {facts.length > 0 && <p className="font-medium">{facts.join(' · ')}</p>}
        {item.notes && <p className="mt-1 whitespace-pre-wrap italic">{item.notes}</p>}
      </header>
      {song?.chart ? <ChordChart source={song.chart} fromKey={song.key} toKey={e.key} size="print" /> : <p className="text-white/60">No chart</p>}
      {TRANSITION[item.transition] && <p className="mt-2 break-inside-avoid break-before-avoid font-semibold">{TRANSITION[item.transition]}</p>}
    </article>
  )
}
