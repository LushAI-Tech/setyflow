import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
} from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, desc, eq, lte } from 'drizzle-orm';
import { emailTokens } from '../db/schema.js';
import type { Database } from '../db/types.js';

/** Links waiting to be opened, for all users together; past it, those that expire first go. */
const MAX_PENDING = 10_000;

/** Postgres-backed email verification links for @nestjs/authentication. */
@Injectable()
export class DrizzleEmailTokenStore implements EmailTokenStore {
  /** Lowered in tests. */
  maxPending = MAX_PENDING;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ emailTokens: this });
  }

  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.db.insert(emailTokens).values(record);
    // Prune as we go so the table stays bounded.
    await this.db
      .delete(emailTokens)
      .where(lte(emailTokens.expiresAt, record.createdAt));
    const [cutoff] = await this.db
      .select({ expiresAt: emailTokens.expiresAt })
      .from(emailTokens)
      .orderBy(desc(emailTokens.expiresAt))
      .limit(1)
      .offset(this.maxPending);
    if (cutoff) {
      await this.db
        .delete(emailTokens)
        .where(lte(emailTokens.expiresAt, cutoff.expiresAt));
    }
  }

  /** One statement, so a link works once however many requests present it. */
  async consumeEmailToken(
    id: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | undefined> {
    const [row] = await this.db
      .delete(emailTokens)
      .where(and(eq(emailTokens.id, id), eq(emailTokens.purpose, purpose)))
      .returning();
    if (!row) return undefined;
    // Optional fields come back absent, never `null` (the store contract's rule).
    const { fingerprint, ...record } = row;
    return { ...record, ...(fingerprint ? { fingerprint } : {}) };
  }

  async deleteUserEmailTokens(
    userId: string,
    purpose: EmailTokenPurpose,
  ): Promise<void> {
    await this.db
      .delete(emailTokens)
      .where(
        and(eq(emailTokens.userId, userId), eq(emailTokens.purpose, purpose)),
      );
  }
}
