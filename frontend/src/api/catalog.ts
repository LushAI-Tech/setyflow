import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { songKeys, type Song, type SongTheme } from './songs'
import type { CreditInput, SongCredit } from './writers'

/** A published catalog song, as every user sees it. */
export interface CatalogSong {
  id: string
  title: string
  originalArtist: string | null
  year: number | null
  key: string | null
  bpm: number | null
  timeSignature: string | null
  theme: SongTheme | null
  durationSec: number | null
  referenceUrl: string | null
  publicDomain: boolean
  /** Only on public-domain songs. */
  chart: string | null
  writers: SongCredit[]
}

export type CatalogStatus = 'draft' | 'published' | 'rejected'

/** How each status is labelled. */
export const CATALOG_STATUS: Record<CatalogStatus, { label: string; tone: 'green' | 'gold' | 'neutral' }> = {
  published: { label: 'Published', tone: 'green' },
  draft: { label: 'To review', tone: 'gold' },
  rejected: { label: 'Rejected', tone: 'neutral' },
}

/** What admins see: review state and where the entry came from. */
export interface AdminCatalogSong extends CatalogSong {
  status: CatalogStatus
  source: 'admin' | 'import'
  reviewNote: string | null
  reviewedAt: string | null
  createdAt: string
}

/** Public-domain songs that ship with the app, ready to import as drafts. */
export interface PublicDomainCollection {
  collection: 'christmas-songs' | 'open-hymnal'
  total: number
  /** Already in the catalog, whatever their status. */
  imported: number
}

/** Admin create/edit. On update, `null` clears a field. */
export interface CatalogSongInput {
  title: string
  originalArtist: string | null
  year: number | null
  key: string | null
  bpm: number | null
  timeSignature: string | null
  theme: SongTheme | null
  durationSec: number | null
  referenceUrl: string | null
  publicDomain: boolean
  chart: string | null
  writers: CreditInput[]
}

export const catalogKeys = {
  all: ['catalog'] as const,
  search: (q: string, theme?: SongTheme) => [...catalogKeys.all, 'search', q, theme ?? 'all'] as const,
  admin: ['admin', 'catalog'] as const,
  adminList: (status: CatalogStatus, q: string, sort: CatalogSort, page: number) => [...catalogKeys.admin, 'list', status, q, sort, page] as const,
  adminSong: (id: string) => [...catalogKeys.admin, 'song', id] as const,
  summary: () => [...catalogKeys.admin, 'summary'] as const,
  imports: () => [...catalogKeys.admin, 'imports'] as const,
}

/** Published catalog songs matching title, artist or writer. */
/** Published catalog songs matching `q`, only of `theme` when given. */
export const catalogSearchQueryOptions = (q: string, theme?: SongTheme) =>
  queryOptions({
    queryKey: catalogKeys.search(q, theme),
    queryFn: () => {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (theme) params.set('theme', theme)
      const query = params.toString()
      return api<CatalogSong[]>(`/catalog${query ? `?${query}` : ''}`)
    },
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  })

/** Copies a catalog song into a library (`bandId` null = personal). */
export function useAddFromCatalog() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, bandId }: { id: string; bandId: string | null }) =>
      api<Song>(`/catalog/${id}/add`, { method: 'POST', body: { bandId } }),
    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(song.id), song)
      void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
    },
  })
}

/* ------------------------------ admin ------------------------------ */

export const ADMIN_CATALOG_PAGE_SIZE = 25

export type CatalogSort = 'newest' | 'oldest' | 'title' | 'title_desc' | 'artist' | 'updated'

export const CATALOG_SORTS: { value: CatalogSort; label: string }[] = [
  { value: 'newest', label: 'Last added' },
  { value: 'oldest', label: 'First added' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'title_desc', label: 'Title Z–A' },
  { value: 'artist', label: 'Artist A–Z' },
  { value: 'updated', label: 'Recently edited' },
]

/** How a tab is sorted until the admin picks something else. */
export const defaultCatalogSort = (status: CatalogStatus): CatalogSort => (status === 'published' ? 'newest' : 'title')

/** One page (from 1) of a tab, and how many songs match in all. */
export const adminCatalogQueryOptions = (status: CatalogStatus, q: string, sort: CatalogSort, page: number) =>
  queryOptions({
    queryKey: catalogKeys.adminList(status, q, sort, page),
    queryFn: () => {
      const search = new URLSearchParams({
        status,
        sort,
        limit: String(ADMIN_CATALOG_PAGE_SIZE),
        offset: String((page - 1) * ADMIN_CATALOG_PAGE_SIZE),
      })
      if (q) search.set('q', q)
      return api<{ songs: AdminCatalogSong[]; total: number }>(`/admin/catalog?${search}`)
    },
    placeholderData: keepPreviousData,
  })

/** One catalog entry, whatever its status. */
export const adminCatalogSongQueryOptions = (id: string) =>
  queryOptions({
    queryKey: catalogKeys.adminSong(id),
    queryFn: () => api<AdminCatalogSong>(`/admin/catalog/${id}`),
  })

export const catalogSummaryQueryOptions = queryOptions({
  queryKey: catalogKeys.summary(),
  queryFn: () =>
    api<{ counts: Record<CatalogStatus, number> }>('/admin/catalog/summary'),
})

export const publicDomainCollectionsQueryOptions = queryOptions({
  queryKey: catalogKeys.imports(),
  queryFn: () => api<PublicDomainCollection[]>('/admin/catalog/imports'),
})

function useInvalidateCatalog() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: catalogKeys.admin })
    void queryClient.invalidateQueries({ queryKey: catalogKeys.all })
    // New writer names may have been added to the shared list.
    void queryClient.invalidateQueries({ queryKey: ['writers'] })
  }
}

export function useCreateCatalogSong() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: (input: CatalogSongInput & { allowDuplicate?: boolean }) =>
      api<AdminCatalogSong>('/admin/catalog', { method: 'POST', body: withoutNulls(input) }),
    onSuccess: invalidate,
  })
}

/** Publishes the song on a supported site's page; its lyrics only if it's public domain. */
export function useCreateCatalogSongFromLink() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: (body: { url: string; publicDomain: boolean }) =>
      api<AdminCatalogSong>('/admin/catalog/from-link', { method: 'POST', body: { ...body, url: body.url.trim() } }),
    onSuccess: invalidate,
  })
}

/** Edits, publishes (`status: 'published'`) or rejects. */
export function useUpdateCatalogSong() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<CatalogSongInput> & { id: string; status?: CatalogStatus; allowDuplicate?: boolean }) =>
      api<AdminCatalogSong>(`/admin/catalog/${id}`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  })
}

export function useDeleteCatalogSong() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/admin/catalog/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  })
}

/** Adds a collection's songs as drafts, skipping any already in the catalog. */
export function useImportCollection() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: (collection: PublicDomainCollection['collection']) =>
      api<{ created: number; skipped: number }>('/admin/catalog/imports', { method: 'POST', body: { collection } }),
    onSuccess: invalidate,
  })
}

/** Create bodies want absent fields, not null. */
function withoutNulls<T extends object>(input: T) {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== ''))
}
