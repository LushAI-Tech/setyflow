import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { meQueryOptions } from '../api/auth'
import { useAuthStore } from '../stores/auth-store'

/**
 * Keeps `/auth/me` loaded through TanStack Query and mirrors the result into
 * the zustand auth store. The only writer of that store. Renders nothing.
 */
export function AuthSessionSync() {
  const { data, isError } = useQuery(meQueryOptions)
  const syncFromQuery = useAuthStore((s) => s.syncFromQuery)

  useEffect(() => {
    // Server unreachable or 5xx after a retry: treat as signed out rather
    // than leaving the app on the loading screen.
    syncFromQuery(isError && data === undefined ? null : data)
  }, [data, isError, syncFromQuery])

  return null
}
