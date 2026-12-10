/** Postgres error codes we turn into HTTP responses. */
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

/** The Postgres error code, looking through Drizzle's wrapping (`cause` chain). */
export function pgErrorCode(error: unknown): string | undefined {
  for (
    let e = error;
    e && typeof e === 'object';
    e = (e as { cause?: unknown }).cause
  ) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

export const isUniqueViolation = (error: unknown) =>
  pgErrorCode(error) === UNIQUE_VIOLATION;
export const isForeignKeyViolation = (error: unknown) =>
  pgErrorCode(error) === FOREIGN_KEY_VIOLATION;
