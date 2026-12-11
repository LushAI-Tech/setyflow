/**
 * Thin fetch wrapper for the backend. Requests go to `/api/*`, which the Vite
 * dev server proxies to the NestJS app, so the browser sees one origin and the
 * HttpOnly session cookie travels with every request.
 */

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

/** The full URL of an API path, for what `api()` can't do (an EventSource, say). */
export const apiUrl = (path: string) => `${API_BASE}${path}`

export type FieldErrors = Partial<Record<string, string>>

export class ApiError extends Error {
  readonly status: number
  /** Per-field messages from a 400 validation response, keyed by field name. */
  readonly fieldErrors: FieldErrors

  constructor(status: number, message: string, fieldErrors: FieldErrors = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

/**
 * Nest's validation errors come as `message: ["email: Enter a valid email address", ...]`.
 * Split them into `{ email: "Enter a valid email address" }`; the first message per field wins.
 */
function parseFieldErrors(messages: string[]): FieldErrors {
  const errors: FieldErrors = {}
  for (const entry of messages) {
    const separator = entry.indexOf(': ')
    if (separator === -1) continue
    const field = entry.slice(0, separator)
    errors[field] ??= entry.slice(separator + 2)
  }
  return errors
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: { message?: string | string[] } = {}
  try {
    body = await res.json()
  } catch {
    // Non-JSON error (proxy down, HTML error page): fall through to defaults.
  }

  if (res.status === 429) {
    return new ApiError(429, 'Too many attempts. Please wait a few minutes and try again.')
  }
  if (Array.isArray(body.message)) {
    return new ApiError(res.status, 'Please fix the highlighted fields.', parseFieldErrors(body.message))
  }
  if (typeof body.message === 'string') {
    // The API names the field it rejects (`title: Already in the catalog`): show it there.
    const fieldErrors = /^[a-zA-Z]+: /.test(body.message) ? parseFieldErrors([body.message]) : {}
    const text = Object.values(fieldErrors)[0] ?? body.message
    return new ApiError(res.status, text, fieldErrors)
  }
  if (res.status >= 500 || res.status === 0) {
    return new ApiError(res.status, 'The server is unavailable. Please try again.')
  }
  return new ApiError(res.status, 'Something went wrong. Please try again.')
}

export async function api<T>(
  path: string,
  { method = 'GET', body }: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      // FormData (a file upload) goes as is: the browser sets the multipart Content-Type.
      headers: body === undefined || body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.')
  }

  if (!res.ok) throw await toApiError(res)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}
