import { ApiError } from './api'

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Something went wrong. Please try again.'
}

/** A field's error from a 400 response, e.g. `fieldError(mutation.error, 'title')`. */
export function fieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.fieldErrors[field] : undefined
}

/** The top-level message unless every problem is shown next to a field. */
export function formError(error: unknown, shownFields: string[]): string | undefined {
  if (!error) return undefined
  if (error instanceof ApiError && Object.keys(error.fieldErrors).length) {
    const unshown = Object.keys(error.fieldErrors).filter((f) => !shownFields.includes(f))
    return unshown.length ? unshown.map((f) => `${f}: ${error.fieldErrors[f]}`).join(' · ') : undefined
  }
  return errorMessage(error)
}
