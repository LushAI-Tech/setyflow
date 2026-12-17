import type { PublicSetlist } from '../../api/public-setlists'
import type { ItemSong, Setlist, SetlistItem } from '../../api/setlists'

/** What printing needs of an item. */
export type PrintItem = Pick<SetlistItem, 'id' | 'type' | 'title' | 'durationSec' | 'leadVocal' | 'notes' | 'transition' | 'effective'> & {
  song: (Pick<ItemSong, 'artist' | 'key' | 'timeSignature' | 'chart'> & { writers: { name: string }[] }) | null
}

/** What printing needs of a setlist: a `Setlist` as it is, or a public one through `printablePublic`. */
export type PrintableSetlist = Pick<Setlist, 'name' | 'eventDate' | 'venue' | 'notes'> & {
  band: { name: string } | null
  items: PrintItem[]
  summary: Pick<Setlist['summary'], 'songCount' | 'totalDurationSec'>
}

/** A setlist opened from its public link, for printing. It comes without ids or the setlist's own notes. */
export function printablePublic(setlist: PublicSetlist): PrintableSetlist {
  return {
    ...setlist,
    notes: null,
    items: setlist.items.map((i, index) => ({
      id: String(index),
      type: i.type,
      title: i.title,
      durationSec: i.durationSec,
      leadVocal: i.leadVocal,
      notes: i.notes,
      transition: i.transition,
      effective: { title: i.title, key: i.key, bpm: i.bpm, durationSec: i.durationSec, capo: i.capo, tuning: i.tuning },
      song:
        i.type === 'song'
          ? { artist: i.artist, key: i.chartKey, timeSignature: i.timeSignature, chart: i.chart, writers: i.writers.map((name) => ({ name })) }
          : null,
    })),
  }
}
