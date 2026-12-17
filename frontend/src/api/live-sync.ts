import { useEffect, useState } from 'react'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, apiUrl } from '../lib/api'
import { openEventStream } from '../lib/event-stream'
import { setlistKeys } from './setlists'

/** "Sync to conductor" in live mode: while active, everyone follows the conductor. */
export interface LiveSyncState {
  active: boolean
  conductor: { id: string; displayName: string } | null
  /** Whether the conductor has live view open: if not, there's nobody to follow. */
  conductorPresent: boolean
  /** The item the conductor is on; null before they move. */
  currentItemId: string | null
  updatedAt: string | null
}

export interface Conductor {
  id: string
  displayName: string
}

const OFF: LiveSyncState = { active: false, conductor: null, conductorPresent: false, currentItemId: null, updatedAt: null }

export const liveSyncKeys = {
  state: (setlistId: string) => [...setlistKeys.all, 'live-sync', setlistId] as const,
  conductors: (setlistId: string) => [...setlistKeys.all, 'live-sync', setlistId, 'conductors'] as const,
}

export const liveSyncQueryOptions = (setlistId: string) =>
  queryOptions({
    queryKey: liveSyncKeys.state(setlistId),
    queryFn: () => api<LiveSyncState>(`/setlists/${setlistId}/live/sync`),
    // The event stream keeps it current.
    staleTime: Infinity,
  })

/** Owner: who conducting can be handed to. */
export const liveConductorsQueryOptions = (setlistId: string) =>
  queryOptions({
    queryKey: liveSyncKeys.conductors(setlistId),
    queryFn: () => api<Conductor[]>(`/setlists/${setlistId}/live/sync/conductors`),
  })

function useSyncWrite<TInput>(setlistId: string, fn: (input: TInput) => Promise<LiveSyncState>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (state) => queryClient.setQueryData(liveSyncKeys.state(setlistId), state),
  })
}

/** Owner: turn sync on (you conduct), or hand conducting to `conductorUserId`. */
export const useStartLiveSync = (setlistId: string) =>
  useSyncWrite(setlistId, (conductorUserId: string | undefined) =>
    api<LiveSyncState>(`/setlists/${setlistId}/live/sync`, { method: 'PUT', body: conductorUserId ? { conductorUserId } : {} }),
  )

/** Owner: turn sync off. */
export const useStopLiveSync = (setlistId: string) =>
  useSyncWrite(setlistId, async () => {
    await api<void>(`/setlists/${setlistId}/live/sync`, { method: 'DELETE' })
    return OFF
  })

/** The conductor: move everyone to an item. */
export const useSetLivePosition = (setlistId: string) =>
  useSyncWrite(setlistId, (itemId: string) =>
    api<LiveSyncState>(`/setlists/${setlistId}/live/sync/position`, { method: 'PUT', body: { itemId } }),
  )

/**
 * Keeps the sync state current from the server's event stream while the live
 * view is open, reconnecting whenever it drops (the server also ends it every
 * 15 minutes); the state comes again on each connect. Returns whether the
 * stream is connected, so a follower can tell their screen may be behind.
 * An `items` event (a key changed, a song marked played) reloads the setlist.
 */
export function useLiveSyncStream(setlistId: string): boolean {
  const queryClient = useQueryClient()
  const [connected, setConnected] = useState(true)
  useEffect(() => {
    if (!setlistId) return
    return openEventStream(apiUrl(`/setlists/${setlistId}/live/sync/events`), {
      on: {
        sync: (data) => queryClient.setQueryData(liveSyncKeys.state(setlistId), JSON.parse(data) as LiveSyncState),
        items: () => void queryClient.invalidateQueries({ queryKey: setlistKeys.detail(setlistId) }),
      },
      onStatus: setConnected,
    })
  }, [setlistId, queryClient])
  return connected
}
