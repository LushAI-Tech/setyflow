import { type KeyboardEvent, useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fieldClasses } from '@setlist/design-system'
import { type PeopleSource, peopleQueryOptions, type PersonCandidate } from '../api/people'
import { errorMessage } from '../lib/errors'
import { useDebouncedValue } from '../lib/use-debounced-value'
import { Avatar } from './UserMenu'

const isEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text)

/**
 * Finds someone with an account to add to a band: by name as you type, or by
 * their whole email. People you know are listed before you type. Only a person
 * picked from the list counts, so an email nobody uses can't be added.
 */
export function PersonPicker({
  source,
  value,
  onChange,
  addedText,
  autoFocus = false,
  suggestAtOnce = false,
}: {
  source: PeopleSource
  value: PersonCandidate | null
  onChange: (person: PersonCandidate | null) => void
  /** After the name of someone who's there already: "is already in this band." */
  addedText: string
  autoFocus?: boolean
  /** List people you know before the field is clicked or typed in. */
  suggestAtOnce?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  // Suggestions wait for the field to be used, then stay: closing them would move what's below mid-click.
  const [used, setUsed] = useState(suggestAtOnce)
  const typed = text.trim()
  const q = useDebouncedValue(typed)
  const results = useQuery({ ...peopleQueryOptions(source, q), enabled: used && !value })
  const settled = q === typed && !results.isPlaceholderData && !results.isFetching
  const options = (used ? (results.data ?? []) : []).filter((p) => !p.added)
  const member = settled && !options.length ? results.data?.find((p) => p.added) : undefined

  if (value) {
    return (
      <div>
        <span className="mb-2 block text-sm font-medium text-white/90">Person</span>
        <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/5 px-4 py-3">
          <Person person={value} />
          <button type="button" className="shrink-0 text-sm font-medium text-violet hover:underline" onClick={() => {
              setUsed(true)
              onChange(null)
            }}>
            Change
          </button>
        </div>
      </div>
    )
  }

  function pick(person: PersonCandidate) {
    setText('')
    setActive(0)
    setUsed(false)
    onChange(person)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setUsed(true)
      setActive((i) => Math.max(0, Math.min(i + 1, options.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Not while results for older text are showing.
      const option = settled ? options[active] : undefined
      if (option) pick(option)
    }
  }

  const listId = `${id}-list`
  const message = results.isError
    ? errorMessage(results.error)
    : member
      ? `${member.displayName} ${addedText}`
      : settled && typed && !options.length
        ? isEmail(typed)
          ? 'No Setyflow account uses that email. Ask them to sign up first.'
          : typed.includes('@')
            ? 'Keep typing: an email has to be complete.'
            : 'Nobody by that name. Check the spelling, or try their email.'
        : 'Type a name, or a whole email address.'

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-white/90">
        Name or email
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
        aria-describedby={`${id}-desc`}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        onClick={() => setUsed(true)}
        placeholder="e.g. Matty"
        maxLength={254}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setUsed(true)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        className={fieldClasses({ extra: 'h-12' })}
      />
      {/* In the flow, not floating: the dialog would cut it off. */}
      {options.length > 0 && (
        <ul id={listId} role="listbox" aria-label="People" className="mt-2 max-h-60 overflow-y-auto rounded-2xl border border-white/15 p-1">
          {options.map((person, i) => (
            <li
              key={person.userId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onClick={() => pick(person)}
              onMouseEnter={() => setActive(i)}
              className={['flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2', i === active ? 'bg-white/15' : ''].join(' ')}
            >
              <Person person={person} />
            </li>
          ))}
        </ul>
      )}
      <p id={`${id}-desc`} role="status" className="mt-2 text-sm text-white/60">
        {message}
      </p>
    </div>
  )
}

function Person({ person }: { person: PersonCandidate }) {
  return (
    <>
      <Avatar name={person.displayName} url={person.avatarUrl} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{person.displayName}</span>
        <span className="block truncate text-sm text-white/55">{person.email}</span>
      </span>
    </>
  )
}
