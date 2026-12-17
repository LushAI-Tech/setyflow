import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, sql } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { bandMembers, bands, users } from '../db/schema.js';
import type { BandRole, Database } from '../db/types.js';
import { UsersRepository } from '../users/users.repository.js';
import { renameOwnWriter } from '../writers/own-writer.js';
import type {
  AddMemberDto,
  CreateBandDto,
  UpdateBandDto,
  UpdateMemberDto,
} from './bands.schemas.js';

const MANAGERS: BandRole[] = ['owner', 'admin'];

@Injectable()
export class BandsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly users: UsersRepository,
  ) {}

  /** The user's role in the band, or `null` when they aren't a member. */
  async roleOf(bandId: string, userId: string): Promise<BandRole | null> {
    const [row] = await this.db
      .select({ role: bandMembers.role })
      .from(bandMembers)
      .where(
        and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, userId)),
      );
    return row?.role ?? null;
  }

  /**
   * The user's role, or a 404 for non-members (so band ids don't leak) and a
   * 403 for members without one of `allowed`.
   */
  async requireRole(
    bandId: string,
    userId: string,
    allowed?: BandRole[],
  ): Promise<BandRole> {
    const role = await this.roleOf(bandId, userId);
    if (!role) throw new NotFoundException('Band not found');
    if (allowed && !allowed.includes(role)) {
      throw new ForbiddenException(
        'Only the band owner or an admin can do that',
      );
    }
    return role;
  }

  /** Creates the band with the creator as its owner. */
  async create(userId: string, dto: CreateBandDto) {
    return this.db.transaction(async (tx) => {
      const [band] = await tx
        .insert(bands)
        .values({ name: dto.name, theme: dto.theme, createdBy: userId })
        .returning();
      await tx
        .insert(bandMembers)
        .values({ bandId: band.id, userId, role: 'owner' });
      return { ...band, myRole: 'owner' as BandRole, memberCount: 1 };
    });
  }

  /** The bands the user belongs to, with their role and the member count. */
  async listForUser(userId: string) {
    return this.db
      .select({
        id: bands.id,
        name: bands.name,
        theme: bands.theme,
        coverImageUrl: bands.coverImageUrl,
        createdAt: bands.createdAt,
        updatedAt: bands.updatedAt,
        myRole: bandMembers.role,
        memberCount: sql<number>`(select count(*)::int from ${bandMembers} bm where bm.band_id = ${bands.id})`,
      })
      .from(bandMembers)
      .innerJoin(bands, eq(bands.id, bandMembers.bandId))
      .where(eq(bandMembers.userId, userId))
      .orderBy(asc(sql`lower(${bands.name})`));
  }

  /** The band with its members. Members only. */
  async get(bandId: string, userId: string) {
    const myRole = await this.requireRole(bandId, userId);
    const [band] = await this.db
      .select()
      .from(bands)
      .where(eq(bands.id, bandId));
    const members = await this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        role: bandMembers.role,
        joinedAt: bandMembers.joinedAt,
      })
      .from(bandMembers)
      .innerJoin(users, eq(users.id, bandMembers.userId))
      .where(eq(bandMembers.bandId, bandId))
      .orderBy(
        sql`case ${bandMembers.role} when 'owner' then 0 when 'admin' then 1 else 2 end`,
        asc(sql`lower(${users.displayName})`),
      );
    return { ...band, myRole, members };
  }

  /** Renames the band or changes its theme. Owner/admin only. */
  async update(bandId: string, userId: string, dto: UpdateBandDto) {
    await this.requireRole(bandId, userId, MANAGERS);
    await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ name: bands.name })
        .from(bands)
        .where(eq(bands.id, bandId))
        .for('update');
      await tx
        .update(bands)
        .set({ name: dto.name, theme: dto.theme })
        .where(eq(bands.id, bandId));
      // Songs it composed show its name too.
      if (current && dto.name !== undefined)
        await renameOwnWriter(tx, { bandId }, current.name, dto.name);
    });
    return this.get(bandId, userId);
  }

  /**
   * Sets (or with `null`, clears) the band's cover image. Owner/admin only.
   * Returns the band and the storage key of the cover it replaced, for the
   * caller to delete.
   */
  async setCover(
    bandId: string,
    userId: string,
    cover: { key: string; url: string } | null,
  ) {
    await this.requireRole(bandId, userId, MANAGERS);
    const previousKey = await this.db.transaction(async (tx) => {
      // Locked, so two uploads at once can't both miss the one they replace.
      const [current] = await tx
        .select({ key: bands.coverImageKey })
        .from(bands)
        .where(eq(bands.id, bandId))
        .for('update');
      await tx
        .update(bands)
        .set({
          coverImageKey: cover?.key ?? null,
          coverImageUrl: cover?.url ?? null,
        })
        .where(eq(bands.id, bandId));
      return current?.key ?? null;
    });
    return { band: await this.get(bandId, userId), previousKey };
  }

  /**
   * Owner only. Deletes the band's songs, setlists and shares with it.
   * Returns the storage key of its cover image, for the caller to delete.
   */
  async remove(bandId: string, userId: string): Promise<string | null> {
    const role = await this.requireRole(bandId, userId);
    if (role !== 'owner')
      throw new ForbiddenException('Only the band owner can delete the band');
    const [deleted] = await this.db
      .delete(bands)
      .where(eq(bands.id, bandId))
      .returning({ coverImageKey: bands.coverImageKey });
    return deleted?.coverImageKey ?? null;
  }

  /** Adds an existing Setyflow user by email. Owner/admin only; only the owner adds admins. */
  async addMember(bandId: string, userId: string, dto: AddMemberDto) {
    const myRole = await this.requireRole(bandId, userId, MANAGERS);
    if (dto.role === 'admin' && myRole !== 'owner') {
      throw new ForbiddenException('Only the band owner can add admins');
    }
    const user = await this.users.findByEmail(dto.email);
    if (!user)
      throw new NotFoundException('No Setyflow account uses that email');
    try {
      await this.db
        .insert(bandMembers)
        .values({ bandId, userId: user.id, role: dto.role });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('Already a member of this band');
      throw error;
    }
    return this.get(bandId, userId);
  }

  /**
   * Changes a member's role. The owner can change anyone but themselves;
   * an admin can only change plain members, and can't make admins.
   */
  async updateMember(
    bandId: string,
    userId: string,
    memberId: string,
    dto: UpdateMemberDto,
  ) {
    const myRole = await this.requireRole(bandId, userId, MANAGERS);
    const target = await this.roleOf(bandId, memberId);
    if (!target) throw new NotFoundException('Member not found');
    this.assertCanManage(myRole, target, userId === memberId);
    if (dto.role === 'admin' && myRole !== 'owner') {
      throw new ForbiddenException('Only the band owner can make admins');
    }
    await this.db
      .update(bandMembers)
      .set({ role: dto.role })
      .where(
        and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, memberId)),
      );
    return this.get(bandId, userId);
  }

  /** Removes a member, or lets a member leave. The owner can't leave (delete the band instead). */
  async removeMember(bandId: string, userId: string, memberId: string) {
    const myRole = await this.requireRole(bandId, userId);
    const target = await this.roleOf(bandId, memberId);
    if (!target) throw new NotFoundException('Member not found');

    if (userId === memberId) {
      if (myRole === 'owner') {
        throw new BadRequestException(
          "The owner can't leave the band; delete it instead",
        );
      }
    } else {
      if (!MANAGERS.includes(myRole)) {
        throw new ForbiddenException(
          'Only the band owner or an admin can remove members',
        );
      }
      this.assertCanManage(myRole, target, false);
    }
    await this.db
      .delete(bandMembers)
      .where(
        and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, memberId)),
      );
  }

  private assertCanManage(myRole: BandRole, target: BandRole, isSelf: boolean) {
    if (isSelf) throw new BadRequestException("You can't change your own role");
    if (target === 'owner')
      throw new ForbiddenException("The owner's role can't be changed");
    if (myRole === 'admin' && target === 'admin') {
      throw new ForbiddenException('Only the band owner can manage admins');
    }
  }
}
