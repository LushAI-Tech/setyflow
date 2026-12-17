import { Button } from '@setlist/design-system'
import { pageNumbers } from '../lib/pages'
import { ChevronLeftIcon, ChevronRightIcon } from './icons'

/** `26–50 of 269` with page buttons. Nothing when it all fits on one page. */
export function Pagination({ page, pageSize, total, onChange, label }: { page: number; pageSize: number; total: number; onChange: (page: number) => void; label: string }) {
  const pages = Math.ceil(total / pageSize)
  if (pages <= 1) return null
  return (
    <nav aria-label={label} className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-white/60 tabular-nums" role="status">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex items-center gap-1.5">
        <Button size="xs" variant="outline" icon={<ChevronLeftIcon size={16} />} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page">
          <span className="max-sm:hidden">Previous</span>
        </Button>
        {pageNumbers(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="px-1 text-white/40" aria-hidden>
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              aria-label={`Page ${n}`}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => onChange(n)}
              className={['h-8 min-w-8 rounded-full px-2 text-sm font-medium tabular-nums transition', n === page ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10 hover:text-white'].join(' ')}
            >
              {n}
            </button>
          ),
        )}
        <Button size="xs" variant="outline" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page">
          <span className="max-sm:hidden">Next</span> <ChevronRightIcon size={16} />
        </Button>
      </div>
    </nav>
  )
}
