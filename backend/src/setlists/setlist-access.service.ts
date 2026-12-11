import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, inArray, or, type SQL } from 'drizzle-orm';
import {
  bandMembers,
  setlistMemberOverrides,
  setlists,
  setlistShares,
} from '../db/schema.js';
import type {
  BandRole,
  Database,
  Setlist,
  SetlistMemberAccess,
  SetlistShareRole,
} from '../db/types.js';

/** What a user may do with a setlist, weakest to strongest. */
export type SetlistRole = 'viewer' | 'editor' | 'owner';

const RANK: Record<SetlistRole, number> = { viewer: 1, editor: 2, owner: 3 };

export const strongest = (
  roles: (SetlistRole | null | undefined)[],
): SetlistRole | null =>
  roles.reduce<SetlistRole | null>(
    (best, role) => (role && (!best || RANK[role] > RANK[best]) ? role : best),
    null,
  );

/**
 * A band member's role on one of that band's own setlists: owners and admins
 * own them; plain members get `access` (their override, else the setlist's
 * `memberAccess`), and `none` means no role at all.
 */
export const roleFromBand = (
  role: BandRole,
  access: SetlistMemberAccess,
): SetlistRole | null =>
  role === 'owner' || role === 'admin'
    ? 'owner'
    : access === 'none'
      ? null
      : access;

const DENIED: Record<SetlistRole, string> = {
  viewer: 'You need access to this setlist',
  editor: 'You can view this setlist but not edit it',
  owner: 'Only the setlist owner can do that',
};

/**
 * The single place that decides who may do what with a setlist. A user's
 * role is the strongest of:
 * - owner of a personal setlist → owner
 * - owner/admin of the setlist's band → owner; any other band member → the
 *   setlist's member access, or their own override (none: nothing)
 * - a share with the user → its role
 * - a share with a band the user is currently in → its role
 */
@Injectable()
export class SetlistAccess {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async roleOf(setlist: Setlist, userId: string): Promise<SetlistRole | null> {
    const candidates: (SetlistRole | null)[] = [];
    if (setlist.ownerUserId === userId) candidates.push('owner');

    const myBands = await this.db
      .select({ bandId: bandMembers.bandId, role: bandMembers.role })
      .from(bandMembers)
      .where(eq(bandMembers.userId, userId));

    const ownBand =
      setlist.bandId && myBands.find((b) => b.bandId === setlist.bandId);
    if (ownBand) {
      const [override] = await this.db
        .select({ access: setlistMemberOverrides.access })
        .from(setlistMemberOverrides)
        .where(
          and(
            eq(setlistMemberOverrides.setlistId, setlist.id),
            eq(setlistMemberOverrides.userId, userId),
          ),
        );
      candidates.push(
        roleFromBand(ownBand.role, override?.access ?? setlist.memberAccess),
      );
    }

    const grantees: SQL[] = [eq(setlistShares.userId, userId)];
    if (myBands.length) {
      grantees.push(
        inArray(
          setlistShares.bandId,
          myBands.map((b) => b.bandId),
        ),
      );
    }
    const shares = await this.db
      .select({ role: setlistShares.role })
      .from(setlistShares)
      .where(and(eq(setlistShares.setlistId, setlist.id), or(...grantees)));
    candidates.push(...shares.map((s): SetlistShareRole => s.role));

    return strongest(candidates);
  }

  /**
   * The setlist and the user's role, if it is at least `min`. 404 when the
   * user has no access at all (ids don't leak), 403 when the role is too weak.
   */
  async require(
    setlistId: string,
    userId: string,
    min: SetlistRole,
  ): Promise<{ setlist: Setlist; role: SetlistRole }> {
    const [setlist] = await this.db
      .select()
      .from(setlists)
      .where(eq(setlists.id, setlistId));
    const role = setlist ? await this.roleOf(setlist, userId) : null;
    if (!setlist || !role) throw new NotFoundException('Setlist not found');
    if (RANK[role] < RANK[min]) throw new ForbiddenException(DENIED[min]);
    return { setlist, role };
  }
}
