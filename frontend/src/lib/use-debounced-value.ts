import { useEffect, useState } from 'react'

/**
 * `value` once it has stopped changing for `delayMs`, so typing in a search
 * box sends one request instead of one per keystroke. An empty value applies
 * at once, so clearing the box doesn't wait.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  const immediate = value === '' || value == null
  useEffect(() => {
    if (immediate) return
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs, immediate])
  return immediate ? value : debounced
}
