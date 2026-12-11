import { queryOptions } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { ItemType, LiveStatus, SetlistSection, SetlistStatus, Transition } from './setlists'

/** A setlist as its public link shows it: read-only, without people or ids. */
export interface PublicSetlist {
  name: string
  eventDate: string | null
  venue: string | null
  status: SetlistStatus
  band: { name: string } | null
  items: PublicItem[]
  summary: { sections: SetlistSection[]; totalDurationSec: number; songCount: number; unknownCount: number }
}

export interface PublicItem {
  type: ItemType
  title: string | null
  artist: string | null
  writers: string[]
  key: string | null
  bpm: number | null
  durationSec: number | null
  capo: number | null
  tuning: string | null
  timeSignature: string | null
  leadVocal: string | null
  notes: string | null
  transition: Transition
  liveStatus: LiveStatus
  chart: string | null
  /** The key the chart is written in. */
  chartKey: string | null
}

export const publicSetlistQueryOptions = (token: string) =>
  queryOptions({
    queryKey: ['public-setlist', token] as const,
    queryFn: () => api<PublicSetlist>(`/public/setlists/${encodeURIComponent(token)}`),
    retry: false,
  })
