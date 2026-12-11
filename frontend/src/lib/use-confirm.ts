import { createContext, useContext } from 'react'
import type { ConfirmDialogProps } from '@setlist/design-system'

/** What to ask: everything `ConfirmDialog` shows, without its open/close wiring. */
export type ConfirmOptions = Omit<ConfirmDialogProps, 'open' | 'onConfirm' | 'onCancel'>

export type Confirm = (options: ConfirmOptions) => Promise<boolean>

export const ConfirmContext = createContext<Confirm | null>(null)

/**
 * Asks in the app's confirm dialog (see `ConfirmProvider`). Resolves `true` on
 * confirm, `false` on cancel, like `window.confirm` but styled:
 *
 *   if (await confirm({ title: 'Delete “X”?', confirmLabel: 'Delete song' })) remove.mutate(id)
 */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm needs a <ConfirmProvider> above it')
  return confirm
}
