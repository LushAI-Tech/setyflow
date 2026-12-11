import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfirmDialog } from '@setlist/design-system'
import { type Confirm, ConfirmContext, type ConfirmOptions } from '../lib/use-confirm'

/** One confirm dialog for the whole app, opened with `useConfirm()`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setOptions(null)
  }, [])

  const confirm = useCallback<Confirm>((next) => {
    // A new question replaces one still open; the old one counts as cancelled.
    resolver.current?.(false)
    setOptions(next)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <ConfirmDialog
        {...(options ?? { title: '', confirmLabel: '' })}
        open={options !== null}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      />
    </ConfirmContext.Provider>
  )
}
