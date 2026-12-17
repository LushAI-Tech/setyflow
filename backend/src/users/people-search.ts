import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { bandMembers, setlistShares, users } from '../db/schema.js';
import { containsPattern } from '../db/search.js';
import type { Database } from '../db/types.js';
import { maskEmail, normalizeEmail } from './users.repository.js';

/** Part of a name, or a whole email. Empty: people you know. */
export const peopleSearchSchema = z.object({
  q: z.string().trim().max(254).default(''),
});
export type PeopleSearchQuery = z.infer<typeof peopleSearchSchema>;

/** Someone to add to a band or share a setlist with. */
export interface PersonCandidate {
  userId: string;
  displayName: string;
  /** Masked, unless the search was for exactly this email. */
  email: string;
  avatarUrl: string | null;
  /** There already: can't be added, only to say so. */
  added: boolean;
}

@Injectable()
export class PeopleSearch {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /**
   * People by part of their name or by their whole email; with no `q`, people
   * the user knows (in a band with them, or someone they shared a setlist
   * with), who also come first. Emails are masked and never matched in part,
   * so this can't be used to collect addresses. `added` is a condition on
   * `users` for who is there already. The caller checks permissions.
   */
  async find(
    userId: string,
    q: string,
    added: SQL,
  ): Promise<PersonCandidate[]> {
    const myBands = this.db
      .select({ id: bandMembers.bandId })
      .from(bandMembers)
      .where(eq(bandMembers.userId, userId));
    const bandmates = this.db
      .select({ id: bandMembers.userId })
      .from(bandMembers)
      .where(inArray(bandMembers.bandId, myBands));
    const sharedWith = this.db
      .select({ id: setlistShares.userId })
      .from(setlistShares)
      .where(
        and(eq(setlistShares.addedBy, userId), isNotNull(setlistShares.userId)),
      );
    const exact = eq(sql`lower(${users.email})`, normalizeEmail(q));
    const known = or(
      inArray(users.id, bandmates),
      inArray(users.id, sharedWith),
    )!;
    // One letter would list strangers at random.
    const byName = and(
      ilike(users.displayName, containsPattern(q)),
      q.length < 2 ? known : undefined,
    );
    const found = await this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        added: sql<boolean>`${added}`,
      })
      .from(users)
      .where(q ? or(exact, byName) : and(known, sql`not ${added}`))
      .orderBy(
        desc(exact),
        asc(added),
        desc(known),
        asc(sql`lower(${users.displayName})`),
        asc(users.id),
      )
      .limit(8);
    return found.map((p) => ({
      ...p,
      // Whoever typed the whole email has it already.
      email: p.email === normalizeEmail(q) ? p.email : maskEmail(p.email),
    }));
  }
}
