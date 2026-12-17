import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { PeopleSource } from './people'
import { SONG_THEMES, type SongTheme } from './songs'

export type BandRole = 'owner' | 'admin' | 'member'

/** What a band plays: a song theme, or `any` for a band that covers several. */
export type BandTheme = SongTheme | 'any'

/** Every song theme, then "Any", so new song themes show up for bands too. */
export const BAND_THEMES: { value: BandTheme; label: string }[] = [...SONG_THEMES, { value: 'any', label: 'Any' }]

/** "Folk", or "Any theme" so it reads on its own. */
export const bandThemeLabel = (theme: BandTheme) =>
  theme === 'any' ? 'Any theme' : (BAND_THEMES.find((t) => t.value === theme)?.label ?? theme)

export interface BandSummary {
  id: string
  name: string
  theme: BandTheme
  coverImageUrl: string | null
  createdAt: string
  updatedAt: string
  myRole: BandRole
  memberCount: number
}

export interface BandMember {
  userId: string
  displayName: string
  email: string
  avatarUrl: string | null
  role: BandRole
  joinedAt: string
}

export interface Band {
  id: string
  name: string
  theme: BandTheme
  coverImageUrl: string | null
  /** The invite link's secret; `null` without a link, and for plain members. */
  inviteToken: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
  myRole: BandRole
  members: BandMember[]
}

export const bandKeys = {
  all: ['bands'] as const,
  list: () => [...bandKeys.all, 'list'] as const,
  detail: (id: string) => [...bandKeys.all, 'detail', id] as const,
}

export const bandsQueryOptions = queryOptions({
  queryKey: bandKeys.list(),
  queryFn: () => api<BandSummary[]>('/bands'),
})

export const bandQueryOptions = (id: string) =>
  queryOptions({
    queryKey: bandKeys.detail(id),
    queryFn: () => api<Band>(`/bands/${id}`),
  })

export const canManageBand = (role: BandRole | undefined) => role === 'owner' || role === 'admin'

/** Every band write returns the band with its members: store it, refresh the list. */
function useBandWrite<TInput>(fn: (input: TInput) => Promise<Band>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (band) => {
      queryClient.setQueryData(bandKeys.detail(band.id), band)
      // Songs the band composed show its name and cover.
      for (const queryKey of [bandKeys.list(), ['writers'], ['songs'], ['setlists']]) void queryClient.invalidateQueries({ queryKey })
    },
  })
}

export function useCreateBand() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; theme: BandTheme }) => api<BandSummary>('/bands', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: bandKeys.list() }),
  })
}

/** Renames the band or changes its theme (omit a field to keep it). */
export const useUpdateBand = (bandId: string) =>
  useBandWrite((input: { name?: string; theme?: BandTheme }) => api<Band>(`/bands/${bandId}`, { method: 'PATCH', body: input }))

/** Uploads a cover image (owner/admin). Send it prepared: a 16:9 JPEG of at most 500 KB. */
export const useSetBandCover = (bandId: string) =>
  useBandWrite((image: Blob) => {
    const form = new FormData()
    form.append('image', image, 'cover.jpg')
    return api<Band>(`/bands/${bandId}/cover`, { method: 'PUT', body: form })
  })

export const useRemoveBandCover = (bandId: string) =>
  useBandWrite(() => api<Band>(`/bands/${bandId}/cover`, { method: 'DELETE' }))

/** Turns on the invite link, or replaces it: the old one stops working. */
export const useSetInviteLink = (bandId: string) =>
  useBandWrite<void>(() => api<Band>(`/bands/${bandId}/invite-link`, { method: 'PUT' }))

export const useRemoveInviteLink = (bandId: string) =>
  useBandWrite<void>(() => api<Band>(`/bands/${bandId}/invite-link`, { method: 'DELETE' }))

/** A band as its invite link shows it. */
export type BandInvite = Pick<BandSummary, 'name' | 'theme' | 'coverImageUrl' | 'memberCount'>

export const bandInviteQueryOptions = (token: string) =>
  queryOptions({
    queryKey: ['band-invite', token] as const,
    queryFn: () => api<BandInvite>(`/band-invites/${encodeURIComponent(token)}`),
    retry: false,
  })

/** Joins with an invite link. A query, though it's a POST, so that coming back from sign-up sends it once. */
export const joinBandQueryOptions = (token: string) =>
  queryOptions({
    queryKey: ['join-band', token] as const,
    queryFn: async ({ client }) => {
      const result = await api<{ bandId: string }>(`/band-invites/${encodeURIComponent(token)}/join`, { method: 'POST' })
      // The band brings its songs and setlists.
      for (const queryKey of [bandKeys.all, ['songs'], ['setlists']]) void client.invalidateQueries({ queryKey })
      return result
    },
    staleTime: Infinity,
    // Someone who left the band can use the link again.
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

/** Finds people to add to the band. */
export const bandPeople = (bandId: string): PeopleSource => ({ path: `/bands/${bandId}/member-candidates`, key: bandKeys.detail(bandId) })

export const useAddBandMember = (bandId: string) =>
  useBandWrite((input: { userId: string; role: 'admin' | 'member' }) =>
    api<Band>(`/bands/${bandId}/members`, { method: 'POST', body: input }),
  )

export const useUpdateBandMember = (bandId: string) =>
  useBandWrite(({ userId, role }: { userId: string; role: 'admin' | 'member' }) =>
    api<Band>(`/bands/${bandId}/members/${userId}`, { method: 'PATCH', body: { role } }),
  )

/** Removing someone, or leaving (your own id). Leaving drops everything band-related from the cache. */
export function useRemoveBandMember(bandId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId }: { userId: string; self: boolean }) =>
      api<void>(`/bands/${bandId}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: (_, { self }) => {
      if (self) {
        queryClient.removeQueries({ queryKey: bandKeys.detail(bandId) })
        void queryClient.invalidateQueries() // setlists and songs reachable through the band change too
      } else {
        void queryClient.invalidateQueries({ queryKey: bandKeys.all })
      }
    },
  })
}

export function useDeleteBand(bandId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>(`/bands/${bandId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: bandKeys.detail(bandId) })
      void queryClient.invalidateQueries()
    },
  })
}
