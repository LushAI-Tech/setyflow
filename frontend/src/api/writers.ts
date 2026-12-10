import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { api } from '../lib/api'

export type WriterRole = 'words_and_music' | 'words' | 'music'

export interface Writer {
  id: string
  name: string
}

/** A writer as credited on a song. */
export interface SongCredit extends Writer {
  role: WriterRole
}

/** Sent with a song: an existing writer by id, or a new name (created on save). */
export type CreditInput = { writerId: string; role: WriterRole } | { name: string; role: WriterRole }

export const WRITER_ROLE_LABEL: Record<WriterRole, string> = {
  words_and_music: 'Words & music',
  words: 'Words',
  music: 'Music',
}

/** The shared writers directory, searched by name. */
export const writersSearchQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ['writers', 'search', q] as const,
    queryFn: () => api<Writer[]>(`/writers${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

/** "A, B" for compact lists. */
export const writerNames = (writers: SongCredit[]) => writers.map((w) => w.name).join(', ')
