import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bandsQueryOptions } from '../api/bands'
import type { SongTheme } from '../api/songs'

export type ThemeFilterValue = SongTheme | 'all'

/**
 * A theme filter for songs added to `bandId`'s library: it starts on the
 * band's theme (unless the band plays any, or it's a personal library) until
 * another is picked.
 */
export function useThemeFilter(bandId: string | null) {
  const bands = useQuery(bandsQueryOptions)
  const bandTheme = bandId ? bands.data?.find((b) => b.id === bandId)?.theme : undefined
  const suggested: SongTheme | null = bandTheme && bandTheme !== 'any' ? bandTheme : null
  const [picked, setPicked] = useState<ThemeFilterValue | null>(null)
  const value: ThemeFilterValue = picked ?? suggested ?? 'all'
  return {
    value,
    /** The theme to search for, or undefined for all. */
    theme: value === 'all' ? undefined : value,
    /** The band's theme, when it's the one applied. */
    fromBand: suggested && value === suggested ? suggested : null,
    setValue: setPicked,
  }
}
