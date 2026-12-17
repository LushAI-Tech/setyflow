import { type FormEvent, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Dialog, TextField } from '@setlist/design-system'
import { useMergeWriter, type Writer, writersSearchQueryOptions } from '../api/writers'
import { errorMessage } from '../lib/errors'
import { useDebouncedValue } from '../lib/use-debounced-value'
import { VerifiedMark } from './VerifiedMark'

/** Admin: pick the author a duplicate is merged into. `onMerged` gets the one kept. */
export function MergeAuthorDialog({ writer, onClose, onMerged }: { writer: Writer; onClose: () => void; onMerged?: (keptId: string) => void }) {
  const [search, setSearch] = useState('')
  const [into, setInto] = useState<Writer | null>(null)
  const q = useDebouncedValue(search.trim())
  const results = useQuery(writersSearchQueryOptions(q))
  const options = (results.data ?? []).filter((w) => w.id !== writer.id)
  const merge = useMergeWriter()

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!into) return
    merge.mutate(
      { id: writer.id, intoId: into.id },
      {
        onSuccess: (kept) => {
          onClose()
          onMerged?.(kept.id)
        },
      },
    )
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Merge “${writer.name}”`}
      description="Pick the author to keep. Every song that credits this one, in people’s libraries too, will credit that author instead."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="merge-form" disabled={!into || merge.isPending}>
            {merge.isPending ? 'Merging…' : 'Merge'}
          </Button>
        </>
      }
    >
      <form id="merge-form" onSubmit={submit} className="space-y-4">
        {merge.error && <Alert>{errorMessage(merge.error)}</Alert>}
        <TextField
          label="Author to keep"
          type="search"
          placeholder="Search by name"
          value={search}
          maxLength={100}
          onChange={(e) => {
            setSearch(e.target.value)
            setInto(null)
          }}
          autoFocus
          autoComplete="off"
        />
        <div role="radiogroup" aria-label="Authors" className="max-h-56 overflow-y-auto rounded-2xl border border-white/15 p-1">
          {options.map((w) => (
            <label key={w.id} className={['flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2', into?.id === w.id ? 'bg-white/15' : 'hover:bg-white/5'].join(' ')}>
              <input type="radio" name="into" checked={into?.id === w.id} onChange={() => setInto(w)} className="size-4 shrink-0 accent-violet" />
              <span className="min-w-0 wrap-anywhere">
                {w.name} {w.verified && <VerifiedMark />}
              </span>
            </label>
          ))}
          {options.length === 0 && <p className="px-3 py-2 text-sm text-white/60">{results.isPending ? 'Loading…' : results.isError ? errorMessage(results.error) : 'No other author with that name.'}</p>}
        </div>
        {into && (
          <p className="text-sm text-white/75">
            “{writer.name}” will be deleted and <strong className="font-medium text-white">{into.name}</strong> kept, with any photo or details it’s missing copied over. This can’t be undone.
          </p>
        )}
      </form>
    </Dialog>
  )
}
