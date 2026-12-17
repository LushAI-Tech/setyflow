import { infiniteQueryOptions, keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CatalogStatus } from './catalog'

export type WriterRole = 'words_and_music' | 'words' | 'music'

export interface Writer {
  id: string
  name: string
  /** Marked by an admin as a known author. */
  verified: boolean
}

/** A writer as credited on a song. */
export interface SongCredit extends Writer {
  role: WriterRole
  photoUrl: string | null
}

/** Sent with a song: an existing writer by id, or a new name (created on save). */
/** `band` is the band whose song it is. */
export type CreditInput = { me: true; role: WriterRole } | { band: true; role: WriterRole } | { writerId: string; role: WriterRole } | { name: string; role: WriterRole }

export const WRITER_ROLE_LABEL: Record<WriterRole, string> = {
  words_and_music: 'Words & music',
  words: 'Words',
  music: 'Music',
}

/** The shared writers directory, searched by name. */
export const writersSearchQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ['writers', 'search', q] as const,
    queryFn: () => api<Writer[]>(`/writers${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

/* ------------------------------ admin ------------------------------ */

/** The fields admins can edit. On update, `null` clears a field. */
export interface WriterInput {
  name: string
  bio: string | null
  bornYear: number | null
  diedYear: number | null
  origin: string | null
  websiteUrl: string | null
}

/** A writer's details, with the catalog songs crediting them (published ones only, unless read as an admin). */
export interface WriterDetails extends Writer, WriterInput {
  photoUrl: string | null
  /** Songs crediting them anywhere, libraries included. Admins only. */
  creditCount?: number
  /** The photo is their profile picture, not one uploaded here. Admins only. */
  photoFromProfile?: boolean
  songs: { id: string; title: string; originalArtist: string | null; year: number | null; status: CatalogStatus; role: WriterRole }[]
}

/** Where admins see and edit a writer. */
export const writerPath = (id: string) => `/admin/catalog/authors/${id}`
/** Where everyone else reads about them. */
export const authorPath = (id: string) => `/authors/${id}`

const writerKey = (id: string) => ['writers', 'detail', id] as const

export const writerQueryOptions = (id: string) =>
  queryOptions({ queryKey: writerKey(id), queryFn: () => api<WriterDetails>(`/admin/writers/${id}`) })

/** A writer in the list of all authors. */
export interface AuthorSummary extends Writer, Pick<WriterInput, 'bornYear' | 'diedYear' | 'origin'> {
  photoUrl: string | null
  /** Published catalog songs crediting them. */
  songCount: number
}

const AUTHOR_PAGE_SIZE = 60

/** Authors worth browsing (verified, or with a published catalog song) matching `q`, a page at a time. */
export const authorsQueryOptions = (q: string) =>
  infiniteQueryOptions({
    queryKey: ['writers', 'public', 'list', q] as const,
    queryFn: ({ pageParam }) =>
      api<AuthorSummary[]>(`/writers/directory?${new URLSearchParams({ ...(q ? { q } : {}), limit: String(AUTHOR_PAGE_SIZE), offset: String(pageParam) })}`),
    initialPageParam: 0,
    // A full page means there may be more; a short one is the end.
    getNextPageParam: (lastPage, pages) => (lastPage.length < AUTHOR_PAGE_SIZE ? undefined : pages.length * AUTHOR_PAGE_SIZE),
    placeholderData: keepPreviousData,
  })

export type AuthorFilter = 'all' | 'verified' | 'unused'

/** Admins also see how many songs credit each author anywhere, libraries included. */
export interface AdminAuthorSummary extends AuthorSummary {
  creditCount: number
}

/** Admin: every author there is, a page at a time in name order. */
export const adminAuthorsQueryOptions = (q: string, filter: AuthorFilter) =>
  infiniteQueryOptions({
    queryKey: ['writers', 'admin-list', filter, q] as const,
    queryFn: ({ pageParam }) =>
      api<AdminAuthorSummary[]>(`/admin/writers?${new URLSearchParams({ ...(q ? { q } : {}), filter, limit: String(AUTHOR_PAGE_SIZE), offset: String(pageParam) })}`),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => (lastPage.length < AUTHOR_PAGE_SIZE ? undefined : pages.length * AUTHOR_PAGE_SIZE),
    placeholderData: keepPreviousData,
  })

/** One writer without drafts: what any signed-in user sees. */
export const authorQueryOptions = (id: string) =>
  queryOptions({ queryKey: ['writers', 'public', id] as const, queryFn: () => api<WriterDetails>(`/writers/${id}`) })

/** Songs show names and photos, so they refresh along with the author lists. */
function useRefreshWriters() {
  const queryClient = useQueryClient()
  return () => {
    for (const queryKey of [['writers', 'search'], ['writers', 'public'], ['writers', 'admin-list'], ['admin', 'catalog'], ['catalog'], ['songs'], ['setlists']]) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }
}

/** Every change answers with the updated writer. */
function useWriterWrite<T>(id: string, request: (input: T) => Promise<WriterDetails>) {
  const queryClient = useQueryClient()
  const refresh = useRefreshWriters()
  return useMutation({
    mutationFn: request,
    onSuccess: (writer) => {
      queryClient.setQueryData(writerKey(id), writer)
      refresh()
    },
  })
}

/** Moves a duplicate's songs to `intoId` and deletes it; answers with the writer kept. */
export function useMergeWriter() {
  const queryClient = useQueryClient()
  const refresh = useRefreshWriters()
  return useMutation({
    mutationFn: ({ id, intoId }: { id: string; intoId: string }) => api<WriterDetails>(`/admin/writers/${id}/merge`, { method: 'POST', body: { intoId } }),
    onSuccess: (kept) => {
      queryClient.setQueryData(writerKey(kept.id), kept)
      refresh()
    },
  })
}

/** Deletes a writer no song credits. */
export function useDeleteWriter() {
  const refresh = useRefreshWriters()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/admin/writers/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  })
}

export const useUpdateWriter = (id: string) =>
  useWriterWrite(id, (input: Partial<WriterInput> & { verified?: boolean }) => api<WriterDetails>(`/admin/writers/${id}`, { method: 'PATCH', body: input }))

/** Send it prepared: a square JPEG (see `PhotoField`). */
export const useSetWriterPhoto = (id: string) =>
  useWriterWrite(id, (image: Blob) => {
    const form = new FormData()
    form.append('image', image, 'photo.jpg')
    return api<WriterDetails>(`/admin/writers/${id}/photo`, { method: 'PUT', body: form })
  })

export const useRemoveWriterPhoto = (id: string) =>
  useWriterWrite<void>(id, () => api<WriterDetails>(`/admin/writers/${id}/photo`, { method: 'DELETE' }))

/** "A, B" for compact lists. */
export const writerNames = (writers: Pick<SongCredit, 'name'>[]) => writers.map((w) => w.name).join(', ')
