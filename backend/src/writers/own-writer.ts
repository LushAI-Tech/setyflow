import { and, eq } from 'drizzle-orm';
import { writers } from '../db/schema.js';
import type { Database } from '../db/types.js';
import { normalizeWriterName } from './writer-name.js';

/** Who a writer entry belongs to: a user or a band. */
export type WriterOwner = { userId: string } | { bandId: string };

export const isOwnedBy = (owner: WriterOwner) =>
  'userId' in owner
    ? eq(writers.userId, owner.userId)
    : eq(writers.bandId, owner.bandId);

/**
 * Passes a user's or band's new name on to their author entry. It keeps its
 * name once verified (the badge vouches for it) or when an admin gave it
 * another one.
 */
export async function renameOwnWriter(
  runner: Pick<Database, 'update'>,
  owner: WriterOwner,
  from: string,
  to: string,
): Promise<void> {
  await runner
    .update(writers)
    .set({ name: normalizeWriterName(to) })
    .where(
      and(
        isOwnedBy(owner),
        eq(writers.verified, false),
        eq(writers.name, normalizeWriterName(from)),
      ),
    );
}
