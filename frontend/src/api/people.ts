import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { api } from '../lib/api'

/** Someone to add to a band or share a setlist with. `added`: they're there already. */
export interface PersonCandidate {
  userId: string
  displayName: string
  /** Masked (`m•••@example.com`), unless you typed the whole address. */
  email: string
  avatarUrl: string | null
  added: boolean
}

/** Where to look for people: the band's or setlist's own search. */
export interface PeopleSource {
  path: string
  key: readonly unknown[]
}

/** People by part of their name or their whole email; with no `q`, people you know. */
export const peopleQueryOptions = ({ path, key }: PeopleSource, q: string) =>
  queryOptions({
    queryKey: [...key, 'people', q],
    queryFn: () => api<PersonCandidate[]>(`${path}?${new URLSearchParams({ q })}`),
    placeholderData: keepPreviousData,
    // Who's there already changes as you add people.
    staleTime: 0,
  })
