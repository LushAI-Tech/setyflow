import { queryOptions } from '@tanstack/react-query'
import { api } from '../lib/api'

/** The sites a song can be added from by its link. */
export const songLinkSitesQueryOptions = queryOptions({
  queryKey: ['song-links', 'sites'],
  queryFn: () => api<string[]>('/song-links/sites'),
  staleTime: Infinity,
})
