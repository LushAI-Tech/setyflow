import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CreditInput, SongCredit } from './writers'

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
  chart: string | null
  referenceUrl: string | null
  tags: string[]
  notes: string | null
  /** Replaces all credits. */
  writers: CreditInput[]
}

export type ArchivedFilter = 'active' | 'archived' | 'all'

export interface SongListParams {
  /** `null` = personal library. */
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

export const songsQueryOptions = (params: SongListParams) =>
  queryOptions({
    queryKey: songKeys.list(params),
    queryFn: () => {
      const search = new URLSearchParams()
      if (params.bandId) search.set('bandId', params.bandId)
      if (params.q) search.set('q', params.q)
      if (params.archived) search.set('archived', params.archived)
      if (params.writerId) search.set('writerId', params.writerId)
      const qs = search.toString()
      return api<Song[]>(`/songs${qs ? `?${qs}` : ''}`)
    },
    // Keep the old results on screen while a new search loads.
    placeholderData: keepPreviousData,
  })

export const songQueryOptions = (id: string) =>
  queryOptions({ queryKey: songKeys.detail(id), queryFn: () => api<Song>(`/songs/${id}`) })

/** Strip nulls for create (the API wants absent fields, not null). */
function forCreate(input: SongInput) {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== ''))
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
