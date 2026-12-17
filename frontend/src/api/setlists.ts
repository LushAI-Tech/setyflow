import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { PeopleSource } from './people'
import { songKeys } from './songs'
import type { SongCredit } from './writers'

export type SetlistRole = 'viewer' | 'editor' | 'owner'
export type SetlistStatus = 'draft' | 'ready' | 'performed'
export type SetlistSource = 'personal' | 'band' | 'shared'
export type ItemType = 'song' | 'break' | 'set_divider' | 'encore' | 'note'
export type Transition = 'stop' | 'segue' | 'pause'
export type LiveStatus = 'planned' | 'played' | 'skipped'

interface SetlistBase {
  id: string
  bandId: string | null
  ownerUserId: string | null
  name: string
  /** `YYYY-MM-DD` */
  eventDate: string | null
  venue: string | null
  targetDurationSec: number | null
  status: SetlistStatus
  notes: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface SetlistSummary extends SetlistBase {
  bandName: string | null
  itemCount: number
  myRole: SetlistRole
  source: SetlistSource
}

/** The library song an item points at (only what a setlist needs). */
export interface ItemSong {
  id: string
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
  archivedAt: string | null
  writers: SongCredit[]
}

export interface SetlistItem {
  id: string
  setlistId: string
  position: number
  type: ItemType
  songId: string | null
  title: string | null
  key: string | null
  bpm: number | null
  durationSec: number | null
  capo: number | null
  tuning: string | null
  leadVocal: string | null
  notes: string | null
  transition: Transition
  liveStatus: LiveStatus
  playedAt: string | null
  song: ItemSong | null
  /** What to perform: the item's override, else the song's default. */
  effective: {
    title: string | null
    key: string | null
    bpm: number | null
    durationSec: number | null
    capo: number | null
    tuning: string | null
  }
}

export interface SetlistSection {
  title: string | null
  durationSec: number
  songCount: number
  unknownCount: number
}

export interface Setlist extends SetlistBase {
  band: { id: string; name: string } | null
  myRole: SetlistRole
  /** Secret of the public read-only link; only owners see it, null when off. */
  publicToken: string | null
  items: SetlistItem[]
  summary: {
    sections: SetlistSection[]
    totalDurationSec: number
    songCount: number
    unknownCount: number
  }
}

export interface SetlistShare {
  id: string
  role: 'editor' | 'viewer'
  addedAt: string
  user: { id: string; displayName: string; email: string } | null
  band: { id: string; name: string } | null
}

/** What a band's plain members may do with one of its setlists; `none` hides it. */
export type MemberAccess = 'editor' | 'viewer' | 'none'

/** Someone in the access list. Emails only reach the setlist's owners. */
export interface Person {
  id: string
  displayName: string
  avatarUrl: string | null
  email?: string
}

/** Who gets the setlist without a share: its owner, or its band's members. */
export interface SetlistPeople {
  owner: Person | null
  band: { id: string; name: string } | null
  /** The band's plain members' default (band setlists only). */
  memberAccess: MemberAccess | null
  members: {
    user: Person
    bandRole: 'owner' | 'admin' | 'member'
    /** This member's own access, in place of `memberAccess`. */
    override: MemberAccess | null
    /** What that gives them, before any share. */
    role: SetlistRole | null
  }[]
}

export interface SetlistInput {
  name: string
  eventDate: string
  venue: string | null
  targetDurationSec: number | null
  status: SetlistStatus
  notes: string | null
}

export interface NewItemInput {
  type: ItemType
  songId?: string
  /** A catalog song: the library's copy is used, made first if needed (library members only). */
  catalogSongId?: string
  title?: string
  key?: string
  bpm?: number
  durationSec?: number
  capo?: number
  tuning?: string
  leadVocal?: string
  notes?: string
  transition?: Transition
  position?: number
}

/** `null` clears an override. */
export interface ItemUpdate {
  title?: string | null
  key?: string | null
  bpm?: number | null
  durationSec?: number | null
  capo?: number | null
  tuning?: string | null
  leadVocal?: string | null
  notes?: string | null
  transition?: Transition
  liveStatus?: LiveStatus
}

export const ROLE_RANK: Record<SetlistRole, number> = { viewer: 1, editor: 2, owner: 3 }
export const can = (role: SetlistRole | undefined, min: SetlistRole) => !!role && ROLE_RANK[role] >= ROLE_RANK[min]

export const setlistKeys = {
  all: ['setlists'] as const,
  list: () => [...setlistKeys.all, 'list'] as const,
  detail: (id: string) => [...setlistKeys.all, 'detail', id] as const,
  shares: (id: string) => [...setlistKeys.all, 'shares', id] as const,
  members: (id: string) => [...setlistKeys.all, 'members', id] as const,
  library: (id: string) => [...setlistKeys.all, 'library', id] as const,
}

export const setlistsQueryOptions = queryOptions({
  queryKey: setlistKeys.list(),
  queryFn: () => api<SetlistSummary[]>('/setlists'),
})

export const setlistQueryOptions = (id: string) =>
  queryOptions({ queryKey: setlistKeys.detail(id), queryFn: () => api<Setlist>(`/setlists/${id}`) })

export const membersQueryOptions = (id: string) =>
  queryOptions({ queryKey: setlistKeys.members(id), queryFn: () => api<SetlistPeople>(`/setlists/${id}/members`) })

function useMembersWrite<TInput>(setlistId: string, fn: (input: TInput) => Promise<SetlistPeople>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (people) => queryClient.setQueryData(setlistKeys.members(setlistId), people),
  })
}

/** Owner. What the band's plain members get by default. */
export const useSetMemberDefault = (setlistId: string) =>
  useMembersWrite(setlistId, (memberAccess: MemberAccess) => api<SetlistPeople>(`/setlists/${setlistId}/members`, { method: 'PATCH', body: { memberAccess } }))

/** Owner. One plain member's access; `null` goes back to the default. */
export const useSetMemberAccess = (setlistId: string) =>
  useMembersWrite(setlistId, ({ userId, access }: { userId: string; access: MemberAccess | null }) =>
    api<SetlistPeople>(`/setlists/${setlistId}/members/${userId}`, { method: 'PUT', body: { access } }),
  )

/** Owner. Turns on the public link, or gives it a new secret (the old link stops working). */
export function useSetPublicLink(setlistId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ publicToken: string }>(`/setlists/${setlistId}/public-link`, { method: 'PUT', body: {} }),
    onSuccess: ({ publicToken }) =>
      queryClient.setQueryData<Setlist>(setlistKeys.detail(setlistId), (s) => (s ? { ...s, publicToken } : s)),
  })
}

/** Owner. Turns the public link off. */
export function useRemovePublicLink(setlistId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>(`/setlists/${setlistId}/public-link`, { method: 'DELETE' }),
    onSuccess: () => queryClient.setQueryData<Setlist>(setlistKeys.detail(setlistId), (s) => (s ? { ...s, publicToken: null } : s)),
  })
}

export const sharesQueryOptions = (id: string) =>
  queryOptions({ queryKey: setlistKeys.shares(id), queryFn: () => api<SetlistShare[]>(`/setlists/${id}/shares`) })

/**
 * Writes that return the whole setlist: put it in the cache as is, and mark
 * the list stale (item counts, names, dates).
 */
function useSetlistWrite<TInput>(setlistId: string, fn: (input: TInput) => Promise<Setlist>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (setlist) => {
      queryClient.setQueryData(setlistKeys.detail(setlistId), setlist)
      void queryClient.invalidateQueries({ queryKey: setlistKeys.list() })
    },
  })
}

export function useCreateSetlist() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Partial<SetlistInput> & { name: string; eventDate: string; bandId?: string }) =>
      api<Setlist>('/setlists', { method: 'POST', body: input }),
    onSuccess: (setlist) => {
      queryClient.setQueryData(setlistKeys.detail(setlist.id), setlist)
      void queryClient.invalidateQueries({ queryKey: setlistKeys.list() })
    },
  })
}

export const useUpdateSetlist = (id: string) =>
  useSetlistWrite(id, (input: Partial<SetlistInput>) => api<Setlist>(`/setlists/${id}`, { method: 'PATCH', body: input }))

export function useDeleteSetlist(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>(`/setlists/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: setlistKeys.detail(id) })
      void queryClient.invalidateQueries({ queryKey: setlistKeys.list() })
    },
  })
}

export function useDuplicateSetlist(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; eventDate: string }) => api<Setlist>(`/setlists/${id}/duplicate`, { method: 'POST', body: input }),
    onSuccess: (copy) => {
      queryClient.setQueryData(setlistKeys.detail(copy.id), copy)
      void queryClient.invalidateQueries({ queryKey: setlistKeys.list() })
    },
  })
}

export function useAddItem(setlistId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: NewItemInput) => api<Setlist>(`/setlists/${setlistId}/items`, { method: 'POST', body: input }),
    onSuccess: (setlist, input) => {
      queryClient.setQueryData(setlistKeys.detail(setlistId), setlist)
      void queryClient.invalidateQueries({ queryKey: setlistKeys.list() })
      // A catalog add may have put a new song in the library.
      if (input.catalogSongId) {
        void queryClient.invalidateQueries({ queryKey: setlistKeys.library(setlistId) })
        void queryClient.invalidateQueries({ queryKey: songKeys.lists() })
      }
    },
  })
}

export const useRemoveItem = (setlistId: string) =>
  useSetlistWrite(setlistId, (itemId: string) =>
    api<Setlist>(`/setlists/${setlistId}/items/${itemId}`, { method: 'DELETE' }),
  )

export const useResetLive = (setlistId: string) =>
  useSetlistWrite(setlistId, () => api<Setlist>(`/setlists/${setlistId}/live/reset`, { method: 'POST' }))

/**
 * Item edits, live status included. Optimistic, so tapping "played" on stage
 * is instant; rolled back if the server refuses.
 */
export function useUpdateItem(setlistId: string) {
  const queryClient = useQueryClient()
  const key = setlistKeys.detail(setlistId)
  return useMutation({
    mutationFn: ({ itemId, ...input }: ItemUpdate & { itemId: string }) =>
      api<Setlist>(`/setlists/${setlistId}/items/${itemId}`, { method: 'PATCH', body: input }),
    // Live mode's Played/Skip and key changes show at once, and snap back on error.
    onMutate: async ({ itemId, liveStatus, ...input }) => {
      const keyChange = 'key' in input
      if (!liveStatus && !keyChange) return { previous: undefined }
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<Setlist>(key)
      if (previous) {
        queryClient.setQueryData<Setlist>(key, {
          ...previous,
          items: previous.items.map((i) => {
            if (i.id !== itemId) return i
            const next = liveStatus ? { ...i, liveStatus } : i
            if (!keyChange) return next
            // No override means the song's own key.
            return { ...next, key: input.key ?? null, effective: { ...next.effective, key: input.key ?? next.song?.key ?? null } }
          }),
        })
      }
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
    },
    onSuccess: (setlist) => queryClient.setQueryData(key, setlist),
  })
}

/** Drag-and-drop order. Optimistic: the list moves at once, and snaps back on error. */
export function useReorderItems(setlistId: string) {
  const queryClient = useQueryClient()
  const key = setlistKeys.detail(setlistId)
  return useMutation({
    mutationFn: (itemIds: string[]) =>
      api<Setlist>(`/setlists/${setlistId}/items/order`, { method: 'PUT', body: { itemIds } }),
    onMutate: async (itemIds) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<Setlist>(key)
      if (previous) {
        const byId = new Map(previous.items.map((i) => [i.id, i]))
        queryClient.setQueryData<Setlist>(key, {
          ...previous,
          items: itemIds.map((id, position) => ({ ...byId.get(id)!, position })),
        })
      }
      return { previous }
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
      // The list may have changed under us (someone else edited): reload it.
      void queryClient.invalidateQueries({ queryKey: key })
    },
    onSuccess: (setlist) => queryClient.setQueryData(key, setlist),
  })
}

function useShareWrite<TInput>(setlistId: string, fn: (input: TInput) => Promise<SetlistShare[]>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (shares) => queryClient.setQueryData(setlistKeys.shares(setlistId), shares),
  })
}

/** Finds people to share the setlist with. */
export const setlistPeople = (setlistId: string): PeopleSource => ({ path: `/setlists/${setlistId}/share-candidates`, key: setlistKeys.shares(setlistId) })

export const useAddShare = (setlistId: string) =>
  useShareWrite(setlistId, (input: { userId?: string; bandId?: string; role: 'editor' | 'viewer' }) =>
    api<SetlistShare[]>(`/setlists/${setlistId}/shares`, { method: 'POST', body: input }),
  )

export const useUpdateShare = (setlistId: string) =>
  useShareWrite(setlistId, ({ shareId, role }: { shareId: string; role: 'editor' | 'viewer' }) =>
    api<SetlistShare[]>(`/setlists/${setlistId}/shares/${shareId}`, { method: 'PATCH', body: { role } }),
  )

export function useRemoveShare(setlistId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (shareId: string) => api<void>(`/setlists/${setlistId}/shares/${shareId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: setlistKeys.shares(setlistId) }),
  })
}

/** A guest removing their own share: they lose the setlist entirely. */
export function useLeaveSetlist(setlistId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (shareId: string) => api<void>(`/setlists/${setlistId}/shares/${shareId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: setlistKeys.detail(setlistId) })
      queryClient.removeQueries({ queryKey: setlistKeys.shares(setlistId) })
      void queryClient.invalidateQueries({ queryKey: setlistKeys.list() })
    },
  })
}

/** A song the picker offers. */
export interface LibrarySong {
  id: string
  title: string
  artist: string | null
  key: string | null
  bpm: number | null
  durationSec: number | null
  writers: SongCredit[]
}

/** Songs an editor may add: the setlist's library (band or owner's), searched by `q`. */
export const librarySearchQueryOptions = (setlistId: string, q: string) =>
  queryOptions({
    queryKey: [...setlistKeys.library(setlistId), q] as const,
    queryFn: () => api<LibrarySong[]>(`/setlists/${setlistId}/library${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })
