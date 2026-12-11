import type { setlists } from '../db/schema.js';

type SetlistStatus = (typeof setlists.$inferSelect)['status'];

/** Today as `YYYY-MM-DD` in the server's time zone, like `event_date`. */
export const today = (now = new Date()) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

/**
 * A setlist whose date has passed counts as performed, whatever it was marked;
 * on the day itself it's still upcoming. Worked out when read, so nothing has
 * to run at midnight, and moving the date ahead again brings back its status.
 */
export function effectiveStatus(
  setlist: { status: SetlistStatus; eventDate: string | null },
  on = today(),
): SetlistStatus {
  return setlist.eventDate && setlist.eventDate < on
    ? 'performed'
    : setlist.status;
}
