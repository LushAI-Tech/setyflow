import { create } from 'zustand'
import type { User } from '../api/auth'

/**
 * `unknown` until the first `/auth/me` answers, so routes don't flash the
 * login page for a user who is already signed in.
 */
export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

interface AuthState {
  user: User | null
  status: AuthStatus
  /**
   * Called only by `<AuthSessionSync>`, which mirrors TanStack Query's
   * `/auth/me` cache here. Don't call it elsewhere: sign in and out with the
   * mutations in `api/auth.ts`, and the store follows the cache.
   */
  syncFromQuery: (user: User | null | undefined) => void
  /**
   * True after a deliberate logout, until someone signs in again. Route guards
   * then send to /login without remembering the page, so the next person who
   * logs in on this device doesn't land on the previous user's page.
   */
  loggedOut: boolean
  /** Called by the logout mutation just before it clears the session. */
  markLoggedOut: () => void
}

/**
 * Read-only mirror of the signed-in user for components
 * (`useAuthStore((s) => s.user)`). The source of truth is the TanStack Query
 * cache (`meQueryOptions`); data flows one way, cache → store.
 */
export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: 'unknown',
  loggedOut: false,
  syncFromQuery: (user) =>
    set(
      user === undefined
        ? { user: null, status: 'unknown' }
        : user
          ? { user, status: 'authenticated', loggedOut: false }
          : { user: null, status: 'anonymous' },
    ),
  markLoggedOut: () => set({ loggedOut: true }),
}))
