import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { authKeys, type User } from './auth'

/** Every change answers with the updated user, which becomes the signed-in user. */
function useProfileWrite<T>(request: (input: T) => Promise<User>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: (user) => {
      queryClient.setQueryData(authKeys.me(), user)
      // Band member lists show names and pictures.
      void queryClient.invalidateQueries({ queryKey: ['bands'] })
    },
  })
}

export const useUpdateProfile = () => useProfileWrite((input: { displayName: string }) => api<User>('/me', { method: 'PATCH', body: input }))

/** Send it prepared: a square JPEG (see `AVATAR` on the profile page). */
export const useSetAvatar = () =>
  useProfileWrite((image: Blob) => {
    const form = new FormData()
    form.append('image', image, 'avatar.jpg')
    return api<User>('/me/avatar', { method: 'PUT', body: form })
  })

export const useRemoveAvatar = () => useProfileWrite(() => api<User>('/me/avatar', { method: 'DELETE' }))
