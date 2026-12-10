import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Alert, Button, buttonClasses, LogoMark } from '@setlist/design-system'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'

export function PageLoading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid place-items-center py-24" role="status" aria-label={label}>
      <LogoMark className="animate-pulse text-white/70" />
    </div>
  )
}

/** A failed page query: "not found" for 404s, else the message and a retry button. */
export function PageError({ error, retry, notFoundLabel = 'page' }: { error: unknown; retry?: () => void; notFoundLabel?: string }) {
  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        title={`This ${notFoundLabel} isn’t here`}
        description="It was deleted, or it isn’t shared with you."
        action={<Link to="/" className={buttonClasses({ variant: 'outline' })}>Back to setlists</Link>}
      />
    )
  }
  return (
    <div className="mx-auto max-w-md py-16">
      <Alert>{errorMessage(error)}</Alert>
      {retry && (
        <Button variant="outline" className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-white/20 px-6 py-16 text-center">
      {icon && <div className="mb-4 grid size-14 place-items-center rounded-full bg-white/10 text-white/80">{icon}</div>}
      <h2 className="text-xl font-medium">{title}</h2>
      {description && <p className="mt-2 max-w-sm text-white/65">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mb-4 inline-flex items-center gap-1 text-sm text-white/65 transition hover:text-white">
      ← {children}
    </Link>
  )
}
