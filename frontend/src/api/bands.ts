import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'

export type BandRole = 'owner' | 'admin' | 'member'

export interface BandSummary {
  id: string
  name: string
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
      void queryClient.invalidateQueries({ queryKey: bandKeys.list() })
    },
  })
}

export function useCreateBand() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string }) => api<BandSummary>('/bands', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: bandKeys.list() }),
  })
}

export const useRenameBand = (bandId: string) =>
  useBandWrite((input: { name: string }) => api<Band>(`/bands/${bandId}`, { method: 'PATCH', body: input }))

export const useAddBandMember = (bandId: string) =>
  useBandWrite((input: { email: string; role: 'admin' | 'member' }) =>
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
