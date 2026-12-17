import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bandsQueryOptions } from '../api/bands'
import { useAuthStore } from '../stores/auth-store'
import { Avatar } from './UserMenu'

/** Who composed a song, when it isn't picked from the authors. */
export type Composer = 'me' | 'band'

/**
 * Switches that credit the song to the signed-in user or, in a band's library
 * (`bandId`), to the band. One at most is on; both off means picking authors.
 */
export function ComposedBy({ value, onChange, bandId }: { value: Composer | null; onChange: (value: Composer | null) => void; bandId: string | null }) {
  const user = useAuthStore((s) => s.user)
  const bands = useQuery({ ...bandsQueryOptions, enabled: !!bandId })
  const band = bandId ? bands.data?.find((b) => b.id === bandId) : undefined
  const toggle = (composer: Composer) => ({ checked: value === composer, onChange: (on: boolean) => onChange(on ? composer : null) })

  return (
    <>
      {user && (
        <ComposerSwitch
          label="Composed by me"
          hint="For your own songs: credits you as the author."
          checkedHint={`By ${user.displayName}. Others on Setyflow see your name, not the song.`}
          name={user.displayName}
          picture={user.avatarUrl}
          {...toggle('me')}
        />
      )}
      {band && (
        <ComposerSwitch
          label="Composed by our band"
          hint={`Credits ${band.name} as the author.`}
          checkedHint={`By ${band.name}. Others on Setyflow see the name, not the song.`}
          name={band.name}
          picture={band.coverImageUrl}
          {...toggle('band')}
        />
      )}
    </>
  )
}

function ComposerSwitch({
  label,
  hint,
  checkedHint,
  name,
  picture,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checkedHint: string
  name: string
  picture: string | null
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <label className="flex cursor-pointer items-center gap-3">
      {checked && (
        <span className="max-sm:hidden">
          <Avatar name={name} url={picture} size={40} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        <span id={id} className="block text-sm wrap-anywhere text-white/60">
          {checked ? checkedHint : hint}
        </span>
      </span>
      <input type="checkbox" role="switch" aria-label={label} aria-describedby={id} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-7 w-12 shrink-0 rounded-full bg-white/20 transition peer-checked:bg-violet peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5"
      />
    </label>
  )
}
