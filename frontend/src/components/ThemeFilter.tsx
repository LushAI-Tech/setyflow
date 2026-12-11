import { SONG_THEMES } from '../api/songs'
import type { ThemeFilterValue } from '../lib/use-theme-filter'

/** "All themes" then each song theme, as a row of pills. */
export function ThemeFilter({
  value,
  onChange,
  size = 'md',
  className = 'mb-4',
}: {
  value: ThemeFilterValue
  onChange: (theme: ThemeFilterValue) => void
  size?: 'sm' | 'md'
  className?: string
}) {
  const options: { value: ThemeFilterValue; label: string }[] = [{ value: 'all', label: 'All themes' }, ...SONG_THEMES]
  return (
    <div role="group" aria-label="Theme" className={['flex flex-wrap', size === 'sm' ? 'gap-1.5' : 'gap-2', className].join(' ')}>
      {options.map((o) => {
        const active = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={[
              'rounded-full border font-medium transition',
              size === 'sm' ? 'h-7 px-3 text-xs' : 'h-8 px-3.5 text-sm',
              active ? 'border-white bg-white text-ink' : 'border-white/20 text-white/75 hover:border-white/40 hover:text-white',
            ].join(' ')}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
