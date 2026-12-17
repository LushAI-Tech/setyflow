import { useId } from 'react'
import { RequiredMark } from '@setlist/design-system'
import { SONG_THEMES } from '../api/songs'
import { CheckIcon } from './icons'

/**
 * A required theme: one large choice per theme so it stands out near the top
 * of the form. Native radios underneath, so arrow keys move between themes and
 * screen readers announce a required group. Song themes by default; bands pass
 * `BAND_THEMES` (the same ones plus "Any").
 */
export function ThemePicker<T extends string = (typeof SONG_THEMES)[number]['value']>({
  value,
  onChange,
  options = SONG_THEMES as { value: T; label: string }[],
  hint = 'What the song is about, for building sets that fit the occasion.',
  error,
  className = '',
}: {
  value: string
  /** `T` comes from `options`, so a state setter can be passed as is. */
  onChange: (theme: NoInfer<T>) => void
  options?: { value: T; label: string }[]
  hint?: string
  error?: string
  className?: string
}) {
  const name = useId()
  return (
    <fieldset className={['flex flex-col gap-2', className].join(' ')} aria-describedby={`${name}-desc`}>
      <legend className="mb-2 text-sm font-medium text-white/90">
        Theme
        <RequiredMark />
        <span className="sr-only"> (required)</span>
      </legend>
      <div
        className={[
          'grid grid-cols-2 gap-2 rounded-2xl p-1',
          options.length > 4 ? 'sm:grid-cols-5' : 'sm:grid-cols-4',
          error ? 'ring-2 ring-[#ffb39a]/70' : '',
        ].join(' ')}
      >
        {options.map((t) => {
          const checked = value === t.value
          return (
            <label
              key={t.value}
              className={[
                'flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white',
                checked
                  ? 'border-white bg-white text-ink shadow-[0_8px_30px_-12px_rgba(255,255,255,0.7)]'
                  : 'border-white/20 bg-white/[0.06] text-white/80 hover:border-white/40 hover:bg-white/10 hover:text-white',
              ].join(' ')}
            >
              <input type="radio" name={name} value={t.value} checked={checked} onChange={() => onChange(t.value)} className="sr-only" required />
              {checked && <CheckIcon size={16} />}
              {t.label}
            </label>
          )
        })}
      </div>
      <p id={`${name}-desc`} className={['text-sm', error ? 'text-[#ffb39a]' : 'text-white/60'].join(' ')}>
        {error ?? hint}
      </p>
    </fieldset>
  )
}
