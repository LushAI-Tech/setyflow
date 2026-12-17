import { infiniteQueryOptions, keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CreditInput, SongCredit } from './writers'

/** What a song is about. The server accepts only these. */
export type SongTheme = 'christian' | 'love' | 'patriot' | 'folk'

/** In menu order, with their labels. */
export const SONG_THEMES: { value: SongTheme; label: string }[] = [
  { value: 'christian', label: 'Christian' },
  { value: 'love', label: 'Love' },
  { value: 'patriot', label: 'Patriot' },
  { value: 'folk', label: 'Folk' },
]

export const songThemeLabel = (theme: SongTheme) => SONG_THEMES.find((t) => t.value === theme)?.label ?? theme

export interface Song {
  id: string
  bandId: string | null
  ownerUserId: string | null
  title: string
  artist: string | null
  key: string | null
  bpm: number | null
  timeSignature: string | null
  durationSec: number | null
  capo: number | null
  tuning: string | null
  theme: SongTheme | null
  chart: string | null
  referenceUrl: string | null
  tags: string[]
  notes: string | null
  /** Authors / composers, in credit order. */
  writers: SongCredit[]
  /** The catalog entry this song was added from, if any. */
  catalogSongId: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

/** The editable fields. On update, `null` clears a field. */
export interface SongInput {
  title: string
  artist: string | null
  key: string | null
  bpm: number | null
  timeSignature: string | null
  durationSec: number | null
  capo: number | null
  tuning: string | null
  theme: SongTheme | null
  chart: string | null
  referenceUrl: string | null
  tags: string[]
  notes: string | null
  /** Replaces all credits. */
  writers: CreditInput[]
}

export type ArchivedFilter = 'active' | 'archived' | 'all'

/** Every library the user can use: their personal one and all their bands'. */
export const ALL_LIBRARIES = 'all'

export interface SongListParams {
  /** `null` = personal library, `ALL_LIBRARIES` = personal and every band's. */
  bandId: string | null
  q?: string
  archived?: ArchivedFilter
  /** Only songs credited to this writer. */
  writerId?: string | null
}

export const songKeys = {
  all: ['songs'] as const,
  lists: () => [...songKeys.all, 'list'] as const,
  list: (p: SongListParams) =>
    [...songKeys.lists(), p.bandId ?? 'personal', p.archived ?? 'active', p.q ?? '', p.writerId ?? ''] as const,
  detail: (id: string) => [...songKeys.all, 'detail', id] as const,
}

function songListSearch(params: SongListParams) {
  const search = new URLSearchParams()
  if (params.bandId === ALL_LIBRARIES) search.set('library', 'all')
  else if (params.bandId) search.set('bandId', params.bandId)
  if (params.q) search.set('q', params.q)
  if (params.archived) search.set('archived', params.archived)
  if (params.writerId) search.set('writerId', params.writerId)
  return search
}

/** Every matching song in one go (pickers, "already in your library" checks). */
export const songsQueryOptions = (params: SongListParams) =>
  queryOptions({
    queryKey: songKeys.list(params),
    queryFn: () => {
      const qs = songListSearch(params).toString()
      return api<Song[]>(`/songs${qs ? `?${qs}` : ''}`)
    },
    // Keep the old results on screen while a new search loads.
    placeholderData: keepPreviousData,
  })

export const SONG_PAGE_SIZE = 50

/**
 * Matching songs a page at a time, in title order, for long lists. Under
 * `songKeys.lists()`, so song writes refresh it like the full list.
 */
export const songsPagesQueryOptions = (params: SongListParams) =>
  infiniteQueryOptions({
    queryKey: [...songKeys.list(params), 'pages'] as const,
    queryFn: ({ pageParam }) => {
      const search = songListSearch(params)
      search.set('limit', String(SONG_PAGE_SIZE))
      search.set('offset', String(pageParam))
      return api<Song[]>(`/songs?${search}`)
    },
    initialPageParam: 0,
    // A full page means there may be more; a short one is the end.
    getNextPageParam: (lastPage, pages) => (lastPage.length < SONG_PAGE_SIZE ? undefined : pages.length * SONG_PAGE_SIZE),
    placeholderData: keepPreviousData,
  })

export const songQueryOptions = (id: string) =>
  queryOptions({ queryKey: songKeys.detail(id), queryFn: () => api<Song>(`/songs/${id}`) })

/** Strip nulls for create (the API wants absent fields, not null). */
function forCreate(input: SongInput) {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== ''))
}

/** Adds the song on a supported site's page to a library (`bandId` null = personal). */
export function useAddSongFromLink() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { url: string; bandId: string | null }) => api<Song>('/songs/from-link', { method: 'POST', body: { ...body, url: body.url.trim() } }),
    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(song.id), song)
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: ['writers'] })
    },
  })
}

export function useCreateSong() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ bandId, ...input }: SongInput & { bandId: string | null }) =>
      api<Song>('/songs', { method: 'POST', body: { ...forCreate(input), ...(bandId ? { bandId } : {}) } }),
    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(song.id), song)
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
      // New writer names typed into the song now exist in the shared list.
      void queryClient.invalidateQueries({ queryKey: ['writers'] })
    },
  })
}

/** Also archives/restores with `{ archived }`. Setlists show song data, so they refresh too. */
/** Replaces a catalog-added song's details with the catalog's current ones. */
export function useSyncSongFromCatalog() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<Song>(`/songs/${id}/sync-catalog`, { method: 'POST', body: {} }),
    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(song.id), song)
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: ['setlists', 'detail'] })
    },
  })
}

export function useUpdateSong() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<SongInput> & { id: string; archived?: boolean }) =>
      api<Song>(`/songs/${id}`, { method: 'PATCH', body: input }),
    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(song.id), song)
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
      // New writer names typed into the song now exist in the shared list.
      void queryClient.invalidateQueries({ queryKey: ['writers'] })
      void queryClient.invalidateQueries({ queryKey: ['setlists', 'detail'] })
    },
  })
}

/** Copies a song into another library: a band (`bandId`) or your personal one (`null`). */
export function useCopySong() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, bandId }: { id: string; bandId: string | null }) =>
      api<Song>(`/songs/${id}/copy`, { method: 'POST', body: { bandId } }),
    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(song.id), song)
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
    },
  })
}

/** 409 when a setlist uses the song (archive it instead). */
export function useDeleteSong() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/songs/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: songKeys.detail(id) })
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
    },
  })
}
