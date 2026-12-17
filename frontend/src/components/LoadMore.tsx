import { useEffect, useRef } from 'react'
import { Alert, Button } from '@setlist/design-system'
import { errorMessage } from '../lib/errors'

/**
 * The end of a paged list: loads the next page when it scrolls into view,
 * with a button as a fallback (and for keyboard users).
 */
export function LoadMore({
  hasMore,
  loading,
  error,
  onLoad,
  shown,
  paged,
  noun,
}: {
  hasMore: boolean
  loading: boolean
  error: unknown
  onLoad: () => void
  shown: number
  /** More than one page was needed: says so when the end is reached. */
  paged: boolean
  noun: string
}) {
  const sentinel = useRef<HTMLDivElement>(null)
  const auto = hasMore && !loading && !error
  useEffect(() => {
    const el = sentinel.current
    if (!el || !auto) return
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && onLoad(), { rootMargin: '400px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [auto, onLoad])

  return (
    <div ref={sentinel} className="mt-4 flex flex-col items-center gap-3 text-sm text-white/55">
      {error ? <Alert>{errorMessage(error)}</Alert> : null}
      {hasMore ? (
        <Button variant="outline" size="sm" disabled={loading} onClick={onLoad}>
          {loading ? 'Loading…' : error ? 'Try again' : `Load more ${noun}`}
        </Button>
      ) : (
        paged && (
          <p role="status">
            All {shown} {noun} shown
          </p>
        )
      )}
    </div>
  )
}
