import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, eq, ilike, inArray, sql } from 'drizzle-orm';
import { catalogSongWriters, songWriters, writers } from '../db/schema.js';
import { containsPattern, escapeLike } from '../db/search.js';
import type { Database, WriterRole } from '../db/types.js';
import type { CreditInput } from './writers.schemas.js';

/** A query runner: the database or a transaction. */
type Runner = Pick<Database, 'select' | 'insert' | 'delete'>;

/** How a credit appears on a song. */
export interface SongCredit {
  id: string;
  name: string;
  role: WriterRole;
}

/** `  john   newton ` → `john newton` (NFC, trimmed, single spaces). */
export function normalizeWriterName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * The shared writers directory: any signed-in user can search it and add
 * names. Only names are exposed, never which songs credit them.
 */
@Injectable()
export class WritersService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Up to `limit` writers whose name contains `q`: exact match, then prefix, then the rest. */
  async search(q: string | undefined, limit = 20) {
    const query = q ? normalizeWriterName(q) : '';
    const columns = { id: writers.id, name: writers.name };
    if (!query) {
      return this.db
        .select(columns)
        .from(writers)
        .orderBy(asc(sql`lower(${writers.name})`))
        .limit(limit);
    }
    const lowered = query.toLowerCase();
    return this.db
      .select(columns)
      .from(writers)
      .where(ilike(writers.name, containsPattern(query)))
      .orderBy(
        sql`case when lower(${writers.name}) = ${lowered} then 0 when lower(${writers.name}) like ${escapeLike(lowered) + '%'} then 1 else 2 end`,
        asc(sql`lower(${writers.name})`),
      )
      .limit(limit);
  }

  /**
   * The writer with this name (any casing), created if new. Returns whether it
   * was created, so the API can answer 201 or 200.
   */
  async findOrCreate(name: string, userId: string, runner: Runner = this.db) {
    const clean = normalizeWriterName(name);
    if (!clean)
      throw new BadRequestException("name: Writer name can't be empty");
    const [created] = await runner
      .insert(writers)
      .values({ name: clean, createdBy: userId })
      .onConflictDoNothing()
      .returning({ id: writers.id, name: writers.name });
    if (created) return { writer: created, created: true };
    const [existing] = await runner
      .select({ id: writers.id, name: writers.name })
      .from(writers)
      .where(eq(sql`lower(${writers.name})`, clean.toLowerCase()));
    return { writer: existing, created: false };
  }

  /**
   * Replaces a song's credits. Each credit names an existing writer by id or a
   * name to find or create. A writer listed twice keeps its first role.
   */
  async setCredits(
    runner: Runner,
    songId: string,
    userId: string,
    credits: CreditInput[],
  ) {
    const ids = await this.resolveCredits(runner, userId, credits);
    await runner.delete(songWriters).where(eq(songWriters.songId, songId));
    if (ids.length) {
      await runner
        .insert(songWriters)
        .values(ids.map((c, position) => ({ songId, ...c, position })));
    }
  }

  /** Same as `setCredits`, for a catalog song. */
  async setCatalogCredits(
    runner: Runner,
    catalogSongId: string,
    userId: string,
    credits: CreditInput[],
  ) {
    const ids = await this.resolveCredits(runner, userId, credits);
    await runner
      .delete(catalogSongWriters)
      .where(eq(catalogSongWriters.catalogSongId, catalogSongId));
    if (ids.length) {
      await runner
        .insert(catalogSongWriters)
        .values(ids.map((c, position) => ({ catalogSongId, ...c, position })));
    }
  }

  /** Credit inputs → distinct writer ids with roles; unknown ids are a 400. */
  private async resolveCredits(
    runner: Runner,
    userId: string,
    credits: CreditInput[],
  ): Promise<{ writerId: string; role: WriterRole }[]> {
    const givenIds = [
      ...new Set(credits.flatMap((c) => ('writerId' in c ? [c.writerId] : []))),
    ];
    if (givenIds.length) {
      const known = await runner
        .select({ id: writers.id })
        .from(writers)
        .where(inArray(writers.id, givenIds));
      if (known.length !== givenIds.length)
        throw new BadRequestException('writers: Unknown writer');
    }

    const ids: { writerId: string; role: WriterRole }[] = [];
    for (const credit of credits) {
      const writerId =
        'writerId' in credit
          ? credit.writerId
          : (await this.findOrCreate(credit.name, userId, runner)).writer.id;
      if (!ids.some((c) => c.writerId === writerId))
        ids.push({ writerId, role: credit.role });
    }
    return ids;
  }

  /** Credits for each song id, in credit order. */
  async creditsFor(
    songIds: string[],
    runner: Runner = this.db,
  ): Promise<Map<string, SongCredit[]>> {
    const bySong = new Map<string, SongCredit[]>(songIds.map((id) => [id, []]));
    if (!songIds.length) return bySong;
    const rows = await runner
      .select({
        songId: songWriters.songId,
        id: writers.id,
        name: writers.name,
        role: songWriters.role,
      })
      .from(songWriters)
      .innerJoin(writers, eq(writers.id, songWriters.writerId))
      .where(inArray(songWriters.songId, songIds))
      .orderBy(asc(songWriters.position));
    for (const { songId, ...credit } of rows) bySong.get(songId)?.push(credit);
    return bySong;
  }

  /** Credits for each catalog song id, in credit order. */
  async catalogCreditsFor(
    ids: string[],
    runner: Runner = this.db,
  ): Promise<Map<string, SongCredit[]>> {
    const byId = new Map<string, SongCredit[]>(ids.map((id) => [id, []]));
    if (!ids.length) return byId;
    const rows = await runner
      .select({
        catalogSongId: catalogSongWriters.catalogSongId,
        id: writers.id,
        name: writers.name,
        role: catalogSongWriters.role,
      })
      .from(catalogSongWriters)
      .innerJoin(writers, eq(writers.id, catalogSongWriters.writerId))
      .where(inArray(catalogSongWriters.catalogSongId, ids))
      .orderBy(asc(catalogSongWriters.position));
    for (const { catalogSongId, ...credit } of rows)
      byId.get(catalogSongId)?.push(credit);
    return byId;
  }
}
