import { useQuery } from '@tanstack/react-query'
import { Select } from '@setlist/design-system'
import { bandsQueryOptions } from '../api/bands'

/**
 * Chooses a library/owner: "Personal" (value `''`) or one of the user's bands.
 * Used for song libraries and for who owns a new setlist.
 */
export function LibraryPicker({
  value,
  onChange,
  label,
  className,
  personalLabel = 'Personal',
  hidePersonal = false,
  excludeBandId,
}: {
  value: string | null
  onChange: (bandId: string | null) => void
  label?: string
  className?: string
  personalLabel?: string
  /** Leave out the personal library (e.g. copying a song that is already there). */
  hidePersonal?: boolean
  /** Leave out one band (e.g. the library a song already belongs to). */
  excludeBandId?: string | null
}) {
  const bands = useQuery(bandsQueryOptions)
  return (
    <Select
      label={label}
      aria-label={label ? undefined : 'Library'}
      className={className}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
    >
      {!hidePersonal && <option value="">{personalLabel}</option>}
      {bands.data?.filter((b) => b.id !== excludeBandId).map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </Select>
  )
}
