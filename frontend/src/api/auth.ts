import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../lib/api'
import { useAuthStore } from '../stores/auth-store'

/** The user as the backend returns it (`PublicUser`). */
export interface User {
  id: string
  email: string
  displayName: string
  avatarUrl: string | null
  emailVerified: boolean
  /** Can curate the global song catalog. */
  isAdmin: boolean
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

export const authKeys = {
  all: ['auth'] as const,
  me: () => [...authKeys.all, 'me'] as const,
}

/**
 * The signed-in user, or `null` when signed out. A 401 is the normal
 * "not signed in" answer, so it resolves to `null` instead of an error.
 */
export const meQueryOptions = queryOptions({
  queryKey: authKeys.me(),
  queryFn: async (): Promise<User | null> => {
    try {
      return await api<User>('/auth/me')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    }
  },
  // Re-check on window focus (catches a logout in another tab), not more often.
  staleTime: 5 * 60_000,
})

/**
 * After any change of who is signed in: set the user, and drop every other
 * cached query, which belonged to the previous user.
 */
function useSetSignedInUser() {
  const queryClient = useQueryClient()
  return (user: User | null) => {
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== authKeys.all[0],
    })
    queryClient.setQueryData(authKeys.me(), user)
  }
}

/** Throws `ApiError`: 401 wrong credentials, 400 field errors, 429 rate limit. */
export function useLoginMutation() {
  const setSignedInUser = useSetSignedInUser()
  return useMutation({
    mutationFn: (input: LoginInput) =>
      api<User>('/auth/login', { method: 'POST', body: input }),
    onSuccess: setSignedInUser,
  })
}

/** Throws `ApiError`: 409 email taken, 400 field errors, 429 rate limit. */
export function useSignUpMutation() {
  const setSignedInUser = useSetSignedInUser()
  return useMutation({
    mutationFn: (input: SignUpInput) =>
      api<User>('/auth/sign-up', { method: 'POST', body: input }),
    onSuccess: setSignedInUser,
  })
}

/**
 * Signs out locally even if the request fails; the cookie expires anyway.
 * Marks the logout as deliberate, so the guards go to /login without a `from`
 * page (see `loggedOut` in the auth store).
 */
export function useLogoutMutation() {
  const setSignedInUser = useSetSignedInUser()
  const markLoggedOut = useAuthStore((s) => s.markLoggedOut)
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      markLoggedOut()
      setSignedInUser(null)
    },
  })
}

/** Emails a reset link. Succeeds for an address without an account too: the API doesn't say. */
export function useForgotPasswordMutation() {
  return useMutation({
    mutationFn: (input: { email: string }) => api<void>('/auth/password/forgot', { method: 'POST', body: input }),
  })
}

/** Sets a new password with an emailed link's token, and signs in. Throws `ApiError`: 400 for a used or expired link. */
export function useResetPasswordMutation() {
  const setSignedInUser = useSetSignedInUser()
  return useMutation({
    mutationFn: (input: { token: string; password: string }) => api<User>('/auth/password/reset', { method: 'POST', body: input }),
    onSuccess: setSignedInUser,
  })
}

/** Emails a verification link to the signed-in user's address. */
export function useSendVerificationEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/auth/email/verification', { method: 'POST' }),
    onError: (error) => {
      // Verified meanwhile, in another tab or on another device.
      if (error instanceof ApiError && error.status === 409) void queryClient.invalidateQueries({ queryKey: authKeys.me() })
    },
  })
}

/**
 * Uses up the token of a verification link. A query, though it's a POST, so a
 * link is only ever sent once however often the page renders.
 */
export const verifyEmailQueryOptions = (token: string) =>
  queryOptions({
    queryKey: ['verify-email', token] as const,
    queryFn: async ({ client }) => {
      const result = await api<{ email: string }>('/auth/email/verify', { method: 'POST', body: { token } })
      void client.invalidateQueries({ queryKey: authKeys.me() })
      return result
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
