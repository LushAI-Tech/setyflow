import { create } from 'zustand'
import { api, ApiError } from '../lib/api'

/** The user as the backend returns it (`PublicUser`). */
export interface User {
  id: string
  email: string
  displayName: string
  avatarUrl: string | null
  emailVerified: boolean
  createdAt: string
}

export interface LoginInput {
  email: string
  password: string
}

export interface SignUpInput {
  email: string
  password: string
  displayName: string
}

/**
 * `unknown` until the first `/auth/me` answers, so routes don't flash the
 * login page for a user who is already signed in.
 */
export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

interface AuthState {
  user: User | null
  status: AuthStatus
  /** Asks the backend who the session cookie belongs to. Safe to call repeatedly. */
  loadSession: () => Promise<void>
  /** Throws `ApiError` (401 wrong credentials, 400 field errors, 429 rate limit). */
  login: (input: LoginInput) => Promise<User>
  /** Throws `ApiError` (409 email taken, 400 field errors, 429 rate limit). */
  signUp: (input: SignUpInput) => Promise<User>
  logout: () => Promise<void>
}

let sessionRequest: Promise<void> | null = null

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: 'unknown',

  loadSession: () => {
    // Collapse concurrent calls (StrictMode runs effects twice in development).
    sessionRequest ??= api<User>('/auth/me')
      .then((user) => set({ user, status: 'authenticated' }))
      .catch((error: unknown) => {
        // 401 is the normal "not signed in" answer; anything else also leaves
        // the user signed out rather than stuck on a loading screen.
        if (!(error instanceof ApiError) || error.status !== 401) console.error(error)
        set({ user: null, status: 'anonymous' })
      })
      .finally(() => {
        sessionRequest = null
      })
    return sessionRequest
  },

  login: async (input) => {
    const user = await api<User>('/auth/login', { method: 'POST', body: input })
    set({ user, status: 'authenticated' })
    return user
  },

  signUp: async (input) => {
    const user = await api<User>('/auth/sign-up', { method: 'POST', body: input })
    set({ user, status: 'authenticated' })
    return user
  },

  logout: async () => {
    try {
      await api<void>('/auth/logout', { method: 'POST' })
    } finally {
      // Sign out locally even if the request failed; the cookie expires anyway.
      set({ user: null, status: 'anonymous' })
    }
  },
}))
