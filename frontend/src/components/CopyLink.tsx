import { useId, useState } from 'react'
import { Button } from '@setlist/design-system'
import { CopyIcon } from './icons'

/** A link to send to people: a read-only field with a Copy button. */
export function CopyLink({ url, label }: { url: string; label: string }) {
  const id = useId()
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard access: the field is selected so it can be copied by hand.
      document.getElementById(id)?.focus()
    }
  }

  return (
    <div className="flex gap-2">
      <input
        id={id}
        readOnly
        value={url}
        aria-label={label}
        onFocus={(e) => e.target.select()}
        className="h-11 min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-4 text-sm text-white/85 outline-none focus:border-violet"
      />
      <Button icon={<CopyIcon size={16} />} onClick={() => void copy()}>
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  )
}
