import { useId } from 'react'
import type { BandSummary } from '../api/bands'
import { CheckIcon } from './icons'

/**
 * Who a new setlist belongs to: you (`null`) or one of your bands, as a row of
 * selectable tiles, since most people are in only a few bands. Native radios
 * underneath, so arrow keys move between them.
 */
export function OwnerPicker({
  bands,
  value,
  onChange,
  label = 'Belongs to',
}: {
  bands: BandSummary[]
  value: string | null
  onChange: (bandId: string | null) => void
  label?: string
}) {
  const name = useId()
  const options = [
    { id: null, title: 'Personal', detail: 'Just you', initial: null, cover: null },
    ...bands.map((b) => ({
      id: b.id,
      title: b.name,
      detail: `${b.memberCount} ${b.memberCount === 1 ? 'member' : 'members'}`,
      initial: b.name.slice(0, 1).toUpperCase(),
      cover: b.coverImageUrl,
    })),
  ]

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-white/90">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => {
          const checked = value === o.id
          return (
            <label
              key={o.id ?? 'personal'}
              className={[
                'flex min-w-0 cursor-pointer items-center gap-3 rounded-2xl border p-3 transition',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white',
                checked ? 'border-white bg-white/[0.12]' : 'border-white/15 bg-white/[0.04] hover:border-white/35 hover:bg-white/[0.07]',
              ].join(' ')}
            >
              <input type="radio" name={name} checked={checked} onChange={() => onChange(o.id)} className="sr-only" />
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-violet to-ember font-semibold"
                style={o.cover ? { backgroundImage: `url("${o.cover}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                {/* A band's cover, else its initial; a person for "Personal". */}
                {o.cover ? null : (o.initial ?? <PersonGlyph />)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{o.title}</span>
                <span className="block truncate text-sm text-white/55">{o.detail}</span>
              </span>
              {checked && <CheckIcon size={18} className="shrink-0" />}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** A simple person silhouette for the personal option. */
function PersonGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  )
}
