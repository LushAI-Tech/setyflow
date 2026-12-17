import type { WriterDetails } from '../api/writers'

/** "1725 – 1807", "Born 1960" or "Died 1807". */
function lifeYears({ bornYear, diedYear }: Pick<WriterDetails, 'bornYear' | 'diedYear'>): string | null {
  if (bornYear != null && diedYear != null) return `${bornYear} – ${diedYear}`
  if (bornYear != null) return `Born ${bornYear}`
  if (diedYear != null) return `Died ${diedYear}`
  return null
}

/** The line under an author's name: their years and where they're from. */
export const authorFacts = (writer: Pick<WriterDetails, 'bornYear' | 'diedYear' | 'origin'>) => [lifeYears(writer), writer.origin].filter(Boolean).join(' · ') || undefined
