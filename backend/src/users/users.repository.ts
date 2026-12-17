import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, sql } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { users } from '../db/schema.js';
import type { Database, User } from '../db/types.js';
import { renameOwnWriter } from '../writers/own-writer.js';

/** What the API exposes about a user. Never includes the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  /** Can curate the global song catalog. */
  isAdmin: boolean;
  createdAt: Date;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerifiedAt !== null,
    isAdmin: user.isAdmin,
    createdAt: user.createdAt,
  };
}

/** Lowercased and trimmed: the form emails are stored and looked up in. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Enough of someone's email to tell two people apart, not to write to them:
 * `matty@example.com` → `m•••@example.com`. For anyone but themselves, as
 * people can be found by name and added without knowing their address.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return `${at > 1 ? email[0] : ''}•••${email.slice(at)}`;
}

export class EmailTakenError extends Error {
  constructor() {
    super('Email is already registered');
  }
}

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Throws `EmailTakenError` when the email is already registered (any casing). */
  async create(input: {
    email: string;
    displayName: string;
    passwordHash: string | null;
  }): Promise<User> {
    try {
      const [user] = await this.db
        .insert(users)
        .values({ ...input, email: normalizeEmail(input.email) })
        .returning();
      return user;
    } catch (error) {
      if (isUniqueViolation(error)) throw new EmailTakenError();
      throw error;
    }
  }

  async findById(id: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.email})`, normalizeEmail(email)));
    return user;
  }

  async recordLogin(id: string, newPasswordHash?: string): Promise<void> {
    await this.db
      .update(users)
      .set({
        lastLoginAt: new Date(),
        ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}),
      })
      .where(eq(users.id, id));
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await this.db.update(users).set({ passwordHash }).where(eq(users.id, id));
  }

  /** Only if `email` is still the user's address: a link sent to an old one verifies nothing. */
  async markEmailVerified(id: string, email: string): Promise<boolean> {
    const updated = await this.db
      .update(users)
      .set({
        emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
      })
      .where(and(eq(users.id, id), eq(users.email, normalizeEmail(email))))
      .returning({ id: users.id });
    return updated.length > 0;
  }

  /**
   * Changes the user's name as others see it, on songs they composed too
   * (see `renameOwnWriter`).
   */
  async updateProfile(
    id: string,
    changes: { displayName: string },
  ): Promise<User> {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ displayName: users.displayName })
        .from(users)
        .where(eq(users.id, id))
        .for('update');
      const [user] = await tx
        .update(users)
        .set(changes)
        .where(eq(users.id, id))
        .returning();
      if (current) {
        await renameOwnWriter(
          tx,
          { userId: id },
          current.displayName,
          user.displayName,
        );
      }
      return user;
    });
  }

  /**
   * Sets (or with `null`, clears) the user's uploaded avatar. Returns the user
   * and the storage key of the avatar it replaced, for the caller to delete.
   */
  async setAvatar(
    id: string,
    avatar: { key: string; url: string } | null,
  ): Promise<{ user: User; previousKey: string | null }> {
    return this.db.transaction(async (tx) => {
      // Locked, so two uploads at once can't both miss the one they replace.
      const [current] = await tx
        .select({ avatarKey: users.avatarKey })
        .from(users)
        .where(eq(users.id, id))
        .for('update');
      const [user] = await tx
        .update(users)
        .set({ avatarKey: avatar?.key ?? null, avatarUrl: avatar?.url ?? null })
        .where(eq(users.id, id))
        .returning();
      return { user, previousKey: current?.avatarKey ?? null };
    });
  }
}
