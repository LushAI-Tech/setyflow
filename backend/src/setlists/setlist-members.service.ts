import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  bandMembers,
  bands,
  setlistMemberOverrides,
  setlists,
  users,
} from '../db/schema.js';
import type {
  BandRole,
  Database,
  Setlist,
  SetlistMemberAccess,
} from '../db/types.js';
import {
  roleFromBand,
  SetlistAccess,
  type SetlistRole,
} from './setlist-access.service.js';
import { maskEmail } from '../users/users.repository.js';
import type {
  SetMemberAccessDto,
  UpdateMemberAccessDto,
} from './setlists.schemas.js';

/** Someone in the access list. Emails only for the setlist's owners, and masked. */
export interface Person {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  email?: string;
}

/** Who gets a setlist without a share: its owner, or its band's members. */
export interface SetlistPeople {
  /** A personal setlist's owner. */
  owner: Person | null;
  band: { id: string; name: string } | null;
  /** What the band's plain members get by default (band setlists only). */
  memberAccess: SetlistMemberAccess | null;
  members: {
    user: Person;
    bandRole: BandRole;
    /** This member's own access, in place of `memberAccess`. */
    override: SetlistMemberAccess | null;
    /** What that gives them here, before any share. */
    role: SetlistRole | null;
  }[];
}

/**
 * The band side of a setlist's access list: what the band's members may do
 * with it, by default and one by one. Shares (guests) are in SetlistsService.
 */
@Injectable()
export class SetlistMembersService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly access: SetlistAccess,
  ) {}

  /** Anyone with access may see who else has it. */
  async list(setlistId: string, userId: string): Promise<SetlistPeople> {
    const { setlist, role } = await this.access.require(
      setlistId,
      userId,
      'viewer',
    );
    return this.people(setlist, userId, role === 'owner');
  }

  /** Owner. What the band's plain members get unless set one by one. */
  async setDefault(
    setlistId: string,
    userId: string,
    dto: UpdateMemberAccessDto,
  ): Promise<SetlistPeople> {
    const { setlist } = await this.requireBandSetlist(setlistId, userId);
    const [updated] = await this.db
      .update(setlists)
      .set({ memberAccess: dto.memberAccess })
      .where(eq(setlists.id, setlist.id))
      .returning();
    return this.people(updated, userId, true);
  }

  /**
   * Owner. One plain member's access; `null` goes back to the default. 400 for
   * the band's owners and admins, who always own its setlists.
   */
  async setMember(
    setlistId: string,
    memberId: string,
    userId: string,
    dto: SetMemberAccessDto,
  ): Promise<SetlistPeople> {
    const { setlist } = await this.requireBandSetlist(setlistId, userId);
    const [member] = await this.db
      .select({ role: bandMembers.role })
      .from(bandMembers)
      .where(
        and(
          eq(bandMembers.bandId, setlist.bandId!),
          eq(bandMembers.userId, memberId),
        ),
      );
    if (!member) throw new NotFoundException('Not a member of this band');
    if (member.role !== 'member') {
      throw new BadRequestException(
        'Band owners and admins always own the band’s setlists',
      );
    }

    if (dto.access === null) {
      await this.db
        .delete(setlistMemberOverrides)
        .where(
          and(
            eq(setlistMemberOverrides.setlistId, setlist.id),
            eq(setlistMemberOverrides.userId, memberId),
          ),
        );
    } else {
      const change = {
        access: dto.access,
        updatedBy: userId,
        updatedAt: new Date(),
      };
      await this.db
        .insert(setlistMemberOverrides)
        .values({ setlistId: setlist.id, userId: memberId, ...change })
        .onConflictDoUpdate({
          target: [
            setlistMemberOverrides.setlistId,
            setlistMemberOverrides.userId,
          ],
          set: change,
        });
    }
    return this.people(setlist, userId, true);
  }

  private async requireBandSetlist(setlistId: string, userId: string) {
    const found = await this.access.require(setlistId, userId, 'owner');
    if (!found.setlist.bandId) {
      throw new BadRequestException(
        'Only band setlists have members; share a personal one instead',
      );
    }
    return found;
  }

  private async people(
    setlist: Setlist,
    viewerId: string,
    withEmails: boolean,
  ): Promise<SetlistPeople> {
    const person = (u: {
      id: string;
      displayName: string;
      avatarUrl: string | null;
      email: string;
    }): Person => ({
      id: u.id,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      ...(withEmails
        ? { email: u.id === viewerId ? u.email : maskEmail(u.email) }
        : {}),
    });
    const userFields = {
      id: users.id,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      email: users.email,
    };

    if (!setlist.bandId) {
      const [owner] = setlist.ownerUserId
        ? await this.db
            .select(userFields)
            .from(users)
            .where(eq(users.id, setlist.ownerUserId))
        : [];
      return {
        owner: owner ? person(owner) : null,
        band: null,
        memberAccess: null,
        members: [],
      };
    }

    const [band] = await this.db
      .select({ id: bands.id, name: bands.name })
      .from(bands)
      .where(eq(bands.id, setlist.bandId));
    const rows = await this.db
      .select({
        user: userFields,
        bandRole: bandMembers.role,
        override: setlistMemberOverrides.access,
      })
      .from(bandMembers)
      .innerJoin(users, eq(users.id, bandMembers.userId))
      .leftJoin(
        setlistMemberOverrides,
        and(
          eq(setlistMemberOverrides.setlistId, setlist.id),
          eq(setlistMemberOverrides.userId, bandMembers.userId),
        ),
      )
      .where(eq(bandMembers.bandId, setlist.bandId))
      // Owners, then admins, then members; by name within each.
      .orderBy(
        sql`case ${bandMembers.role} when 'owner' then 0 when 'admin' then 1 else 2 end`,
        asc(sql`lower(${users.displayName})`),
      );
    return {
      owner: null,
      band: band ?? null,
      memberAccess: setlist.memberAccess,
      members: rows.map((r) => {
        // Overrides only apply to plain members.
        const override = r.bandRole === 'member' ? r.override : null;
        return {
          user: person(r.user),
          bandRole: r.bandRole,
          override,
          role: roleFromBand(r.bandRole, override ?? setlist.memberAccess),
        };
      }),
    };
  }
}
