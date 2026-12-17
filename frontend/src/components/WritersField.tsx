import { useId, useState } from 'react'
import { useDebouncedValue } from '../lib/use-debounced-value'
import type { KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fieldClasses, IconButton, RequiredMark } from '@setlist/design-system'
import { WRITER_ROLE_LABEL, type WriterRole, writersSearchQueryOptions } from '../api/writers'
import { XIcon } from './icons'
import { VerifiedMark } from './VerifiedMark'

/** A credit being edited: an existing writer (`id`) or a new name (`id` null, created on save). */
export interface CreditDraft {
  id: string | null
  name: string
  role: WriterRole
}

const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * Authors / composers of a song. Type to search the shared writers list; pick
 * a match, or add a new name. Each credit has a role (words, music or both).
 */
export function WritersField({
  value,
  onChange,
  error,
  required = false,
}: {
  value: CreditDraft[]
  onChange: (credits: CreditDraft[]) => void
  error?: string
  /** At least one writer: marks the label; the form checks it on save. */
  required?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const q = useDebouncedValue(text.trim())
  const results = useQuery({ ...writersSearchQueryOptions(q), enabled: open && q.length > 0 })

  const taken = (name: string, writerId: string | null) =>
    value.some((c) => (writerId && c.id === writerId) || sameName(c.name, name))
  const matches = (q ? (results.data ?? []) : []).filter((w) => !taken(w.name, w.id))
  const exact = (results.data ?? []).some((w) => sameName(w.name, q))
  const canAddNew = q.length > 0 && !exact && !taken(q, null)
  const options = [
    ...matches.map((w) => ({ key: w.id, label: w.name, verified: w.verified, credit: { id: w.id, name: w.name } })),
    ...(canAddNew ? [{ key: '__new', label: `Add “${q}” as a new writer`, verified: false, credit: { id: null, name: q } }] : []),
  ]

  function add(credit: { id: string | null; name: string }) {
    onChange([...value, { ...credit, role: 'words_and_music' }])
    setText('')
    setActive(0)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => Math.min(i + 1, options.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      // Never submit the whole song form from here.
      e.preventDefault()
      const option = options[active]
      if (option) add(option.credit)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation() // keep the dialog open
      setOpen(false)
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  const listId = `${id}-list`
  const showList = open && q.length > 0 && options.length > 0

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-white/90">
        Authors / composers
        {required && <RequiredMark />}
      </label>

      {value.length > 0 && (
        <ul className="space-y-2" aria-label="Credited writers">
          {value.map((credit, i) => (
            <li key={credit.id ?? `new-${credit.name}`} className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-1.5 pr-1.5 pl-4">
              <span className="min-w-0 flex-1 truncate">
                {credit.name}
                {!credit.id && <span className="ml-2 text-xs text-violet">new</span>}
              </span>
              <select
                aria-label={`What ${credit.name} wrote`}
                value={credit.role}
                onChange={(e) => onChange(value.map((c, j) => (j === i ? { ...c, role: e.target.value as WriterRole } : c)))}
                className="h-9 cursor-pointer rounded-full border border-white/15 bg-transparent px-3 text-sm text-white outline-none focus:border-white/60 [&>option]:bg-plum"
              >
                {(Object.keys(WRITER_ROLE_LABEL) as WriterRole[]).map((r) => (
                  <option key={r} value={r}>{WRITER_ROLE_LABEL[r]}</option>
                ))}
              </select>
              <IconButton size="sm" label={`Remove ${credit.name}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <XIcon size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-required={required && value.length === 0 ? true : undefined}
          autoComplete="off"
          placeholder={value.length ? 'Add another writer' : 'Search or add a writer'}
          value={text}
          maxLength={200}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className={fieldClasses({ invalid: Boolean(error), extra: 'h-12' })}
        />
        {showList && (
          <ul
            id={listId}
            role="listbox"
            className="absolute inset-x-0 top-full z-20 mt-2 max-h-60 overflow-y-auto rounded-2xl border border-white/15 bg-plum p-1 shadow-2xl"
          >
            {options.map((option, i) => (
              <li
                key={option.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: runs before the input's blur closes the list
                onMouseDown={(e) => {
                  e.preventDefault()
                  add(option.credit)
                }}
                onMouseEnter={() => setActive(i)}
                className={[
                  'cursor-pointer rounded-xl px-3 py-2',
                  i === active ? 'bg-white/15' : '',
                  option.credit.id ? '' : 'text-violet',
                ].join(' ')}
              >
                {option.label} {option.verified && <VerifiedMark />}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className={['text-sm', error ? 'text-[#ffb39a]' : 'text-white/60'].join(' ')}>
        {error ?? 'Shared with everyone on Setyflow, so each name is entered once. Your songs stay private.'}
      </p>
    </div>
  )
}
