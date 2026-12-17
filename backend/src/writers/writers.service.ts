import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import {
  bands,
  catalogSongs,
  catalogSongWriters,
  songs,
  songWriters,
  users,
  writers,
} from '../db/schema.js';
import { containsPattern, escapeLike } from '../db/search.js';
import type { CatalogStatus, Database, WriterRole } from '../db/types.js';
import { isOwnedBy, type WriterOwner } from './own-writer.js';
import { normalizeWriterName } from './writer-name.js';
import type {
  AdminListWritersQuery,
  CreditInput,
  ListWritersQuery,
  UpdateWriterDto,
} from './writers.schemas.js';

/** A query runner: the database or a transaction. */
type Runner = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

/** How a credit appears on a song. */
export interface SongCredit {
  id: string;
  name: string;
  role: WriterRole;
  photoUrl: string | null;
  verified: boolean;
}

/** A writer's page: their details and the catalog songs crediting them. */
export interface WriterDetails {
  id: string;
  name: string;
  verified: boolean;
  photoUrl: string | null;
  bio: string | null;
  bornYear: number | null;
  diedYear: number | null;
  origin: string | null;
  websiteUrl: string | null;
  songs: {
    id: string;
    title: string;
    originalArtist: string | null;
    year: number | null;
    status: CatalogStatus;
    role: WriterRole;
  }[];
  /** Admins only: songs crediting them anywhere, private libraries included. Only the number. */
  creditCount?: number;
  /** Admins only: the photo is the user's profile picture or band's cover, not one uploaded here. */
  photoFromProfile?: boolean;
}

/**
 * A writer's photo: their own, else the profile picture of the user (or cover
 * of the band) they are, read live so it's never out of date.
 */
const photoUrl = sql<string | null>`coalesce(
  ${writers.photoUrl},
  (select ${users.avatarUrl} from ${users} where ${users.id} = ${writers.userId}),
  (select ${bands.coverImageUrl} from ${bands} where ${bands.id} = ${writers.bandId})
)`;

/** Matches writers whose name contains `q`; everyone when it's empty. */
const nameContains = (q: string | undefined) => {
  const query = q ? normalizeWriterName(q) : '';
  return query ? ilike(writers.name, containsPattern(query)) : undefined;
};

/**
 * The shared writers directory: any signed-in user can search it and add
 * names. They never see which library songs credit a writer.
 */
@Injectable()
export class WritersService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Up to `limit` writers whose name contains `q`: exact match, then prefix, then the rest, verified ones first in each. */
  async search(q: string | undefined, limit = 20) {
    const query = q ? normalizeWriterName(q) : '';
    const columns = {
      id: writers.id,
      name: writers.name,
      verified: writers.verified,
    };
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
        desc(writers.verified),
        asc(sql`lower(${writers.name})`),
      )
      .limit(limit);
  }

  /**
   * A page of the writers worth browsing: verified, or credited on a published
   * catalog song. Names only used in private libraries are left out.
   */
  list(query: ListWritersQuery) {
    const { catalog, columns } = this.listParts();
    return this.db
      .select(columns)
      .from(writers)
      .leftJoin(catalog, eq(catalog.writerId, writers.id))
      .where(
        and(
          nameContains(query.q),
          or(eq(writers.verified, true), sql`${catalog.published} > 0`),
        ),
      )
      .orderBy(desc(writers.verified), asc(sql`lower(${writers.name})`))
      .limit(query.limit)
      .offset(query.offset);
  }

  /** A page of every writer in name order, with how many songs credit each anywhere. */
  adminList(query: AdminListWritersQuery) {
    const { catalog, columns } = this.listParts();
    const library = this.db
      .select({
        writerId: songWriters.writerId,
        credits: sql<number>`count(*)::int`.as('library_credits'),
      })
      .from(songWriters)
      .groupBy(songWriters.writerId)
      .as('library');
    const filters: Record<typeof query.filter, SQL | undefined> = {
      all: undefined,
      verified: eq(writers.verified, true),
      unused: and(isNull(catalog.writerId), isNull(library.writerId)),
    };
    return this.db
      .select({
        ...columns,
        creditCount: sql<number>`coalesce(${catalog.credits}, 0) + coalesce(${library.credits}, 0)`,
      })
      .from(writers)
      .leftJoin(catalog, eq(catalog.writerId, writers.id))
      .leftJoin(library, eq(library.writerId, writers.id))
      .where(and(nameContains(query.q), filters[query.filter]))
      .orderBy(asc(sql`lower(${writers.name})`))
      .limit(query.limit)
      .offset(query.offset);
  }

  /** What both lists share: catalog credits per writer, and the columns of a card. */
  private listParts() {
    const catalog = this.db
      .select({
        writerId: catalogSongWriters.writerId,
        credits: sql<number>`count(*)::int`.as('catalog_credits'),
        published:
          sql<number>`(count(*) filter (where ${catalogSongs.status} = 'published'))::int`.as(
            'published',
          ),
      })
      .from(catalogSongWriters)
      .innerJoin(
        catalogSongs,
        eq(catalogSongs.id, catalogSongWriters.catalogSongId),
      )
      .groupBy(catalogSongWriters.writerId)
      .as('catalog');
    const columns = {
      id: writers.id,
      name: writers.name,
      verified: writers.verified,
      photoUrl,
      bornYear: writers.bornYear,
      diedYear: writers.diedYear,
      origin: writers.origin,
      /** Published catalog songs. */
      songCount: sql<number>`coalesce(${catalog.published}, 0)`,
    };
    return { catalog, columns };
  }

  /**
   * The writer with this name (any casing), created if new. Returns whether it
   * was created, so the API can answer 201 or 200.
   */
  async findOrCreate(name: string, userId: string, runner: Runner = this.db) {
    const clean = normalizeWriterName(name);
    if (!clean)
      throw new BadRequestException("name: Writer name can't be empty");
    // Users' and bands' own entries can share the name: those come last.
    const find = async () =>
      (
        await runner
          .select({ id: writers.id, name: writers.name })
          .from(writers)
          .where(eq(sql`lower(${writers.name})`, clean.toLowerCase()))
          .orderBy(
            desc(writers.verified),
            asc(writers.ownEntry),
            asc(writers.createdAt),
          )
          .limit(1)
      )[0];
    const existing = await find();
    if (existing) return { writer: existing, created: false };
    const [created] = await runner
      .insert(writers)
      .values({ name: clean, createdBy: userId })
      .onConflictDoNothing()
      .returning({ id: writers.id, name: writers.name });
    if (created) return { writer: created, created: true };
    // Someone else added it in between.
    return { writer: await find(), created: false };
  }

  /**
   * The writer who is this user or band, created from their profile the first
   * time. Another writer with the same name may be someone else, so it's never
   * taken over, unless `userId` typed it in themselves and only libraries use it.
   */
  private async ownWriterId(
    owner: WriterOwner,
    userId: string,
    runner: Runner,
  ): Promise<string> {
    const find = async () =>
      (
        await runner
          .select({ id: writers.id })
          .from(writers)
          .where(isOwnedBy(owner))
      ).at(0)?.id;
    const existing = await find();
    if (existing) return existing;

    const [profile] =
      'userId' in owner
        ? await runner
            .select({ name: users.displayName })
            .from(users)
            .where(eq(users.id, owner.userId))
        : await runner
            .select({ name: bands.name })
            .from(bands)
            .where(eq(bands.id, owner.bandId));
    const name = normalizeWriterName(profile.name);
    const [claimed] = await runner
      .update(writers)
      .set({ ...owner, ownEntry: true })
      .where(
        and(
          eq(sql`lower(${writers.name})`, name.toLowerCase()),
          eq(writers.createdBy, userId),
          eq(writers.ownEntry, false),
          eq(writers.verified, false),
          notInArray(
            writers.id,
            runner
              .select({ id: catalogSongWriters.writerId })
              .from(catalogSongWriters),
          ),
        ),
      )
      .returning({ id: writers.id });
    if (claimed) return claimed.id;
    const [created] = await runner
      .insert(writers)
      .values({ name, ...owner, ownEntry: true, createdBy: userId })
      .onConflictDoNothing()
      .returning({ id: writers.id });
    // Nothing created: another request just did.
    return created?.id ?? (await find())!;
  }

  /* ---------------------------- admin ---------------------------- */

  /**
   * The writer, with the catalog songs crediting them: all of them for admins,
   * or only the published ones. Library songs stay private.
   */
  async details(
    id: string,
    { publishedOnly = false }: { publishedOnly?: boolean } = {},
  ): Promise<WriterDetails> {
    const [row] = await this.db
      .select({
        id: writers.id,
        name: writers.name,
        verified: writers.verified,
        photoUrl,
        bio: writers.bio,
        bornYear: writers.bornYear,
        diedYear: writers.diedYear,
        origin: writers.origin,
        websiteUrl: writers.websiteUrl,
        photoFromProfile: sql<boolean>`${writers.photoUrl} is null and (${writers.userId} is not null or ${writers.bandId} is not null)`,
      })
      .from(writers)
      .where(eq(writers.id, id));
    if (!row) throw new NotFoundException('Writer not found');
    const { photoFromProfile, ...writer } = row;
    const songs = await this.db
      .select({
        id: catalogSongs.id,
        title: catalogSongs.title,
        originalArtist: catalogSongs.originalArtist,
        year: catalogSongs.year,
        status: catalogSongs.status,
        role: catalogSongWriters.role,
      })
      .from(catalogSongWriters)
      .innerJoin(
        catalogSongs,
        eq(catalogSongs.id, catalogSongWriters.catalogSongId),
      )
      .where(
        and(
          eq(catalogSongWriters.writerId, id),
          publishedOnly ? eq(catalogSongs.status, 'published') : undefined,
        ),
      )
      .orderBy(asc(sql`lower(${catalogSongs.title})`));
    if (publishedOnly) return { ...writer, songs };
    const inLibraries = await this.db.$count(
      songWriters,
      eq(songWriters.writerId, id),
    );
    return {
      ...writer,
      songs,
      creditCount: songs.length + inLibraries,
      photoFromProfile: photoFromProfile && !!writer.photoUrl,
    };
  }

  /** Edits a writer. A new name shows on every song crediting them. */
  async update(id: string, dto: UpdateWriterDto): Promise<WriterDetails> {
    const current = await this.details(id);
    const changes = Object.fromEntries(
      Object.entries(dto).filter(([, v]) => v !== undefined),
    ) as UpdateWriterDto;
    if (changes.name !== undefined)
      changes.name = normalizeWriterName(changes.name);
    const { bornYear, diedYear } = { ...current, ...changes };
    if (bornYear != null && diedYear != null && diedYear < bornYear) {
      throw new BadRequestException(
        "diedYear: Death year can't be before the birth year",
      );
    }
    if (Object.keys(changes).length) {
      try {
        await this.db.update(writers).set(changes).where(eq(writers.id, id));
      } catch (error) {
        if (isUniqueViolation(error))
          throw new ConflictException('name: Another writer has this name');
        throw error;
      }
    }
    return this.details(id);
  }

  /**
   * Sets (or with `null`, clears) the writer's photo. Returns the writer and
   * the storage key of the photo it replaced, for the caller to delete.
   */
  async setPhoto(id: string, photo: { key: string; url: string } | null) {
    const previousKey = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ photoKey: writers.photoKey })
        .from(writers)
        .where(eq(writers.id, id))
        .for('update');
      if (!current) throw new NotFoundException('Writer not found');
      await tx
        .update(writers)
        .set({ photoKey: photo?.key ?? null, photoUrl: photo?.url ?? null })
        .where(eq(writers.id, id));
      return current.photoKey;
    });
    return { writer: await this.details(id), previousKey };
  }

  /**
   * Merges a duplicate into another writer: every song crediting it, in
   * private libraries too, credits `intoId` instead, and the duplicate is
   * deleted. Details `intoId` lacks are taken from it. Returns the writer kept
   * and the storage key of a photo no longer used.
   */
  async merge(id: string, intoId: string) {
    if (id === intoId)
      throw new BadRequestException('intoId: Pick a different author');
    const unusedKey = await this.db.transaction(async (tx) => {
      // Locked in one order, so two merges can't deadlock; no song can credit either meanwhile.
      const rows = await tx
        .select()
        .from(writers)
        .where(inArray(writers.id, [id, intoId]))
        .orderBy(asc(writers.id))
        .for('update');
      const from = rows.find((w) => w.id === id);
      const into = rows.find((w) => w.id === intoId);
      if (!from || !into) throw new NotFoundException('Writer not found');
      const owned = (w: typeof from) => !!(w.userId ?? w.bandId);
      if (owned(from) && owned(into)) {
        throw new ConflictException(
          'These are two different people or bands on Setyflow, each with their own account',
        );
      }

      for (const [table, songId] of [
        ['song_writers', 'song_id'],
        ['catalog_song_writers', 'catalog_song_id'],
      ]) {
        const t = sql.identifier(table);
        const song = sql.identifier(songId);
        // Songs crediting both keep one credit: the earlier place, and both roles together.
        await tx.execute(sql`
          update ${t} as kept
          set role = case when kept.role = dup.role then kept.role else 'words_and_music' end,
              position = least(kept.position, dup.position)
          from ${t} as dup
          where kept.writer_id = ${intoId} and dup.writer_id = ${id} and kept.${song} = dup.${song}`);
        await tx.execute(sql`
          delete from ${t} as dup using ${t} as kept
          where kept.writer_id = ${intoId} and dup.writer_id = ${id} and kept.${song} = dup.${song}`);
        await tx.execute(
          sql`update ${t} set writer_id = ${intoId} where writer_id = ${id}`,
        );
      }

      const takesPhoto = !into.photoUrl && !!from.photoUrl;
      // Years go together: half from each could contradict.
      const years =
        into.bornYear == null && into.diedYear == null ? from : into;
      // First, so what must be unique (the linked user or band) is free to move.
      await tx.delete(writers).where(eq(writers.id, id));
      await tx
        .update(writers)
        .set({
          userId: into.userId ?? from.userId,
          bandId: into.bandId ?? from.bandId,
          ownEntry: into.ownEntry || from.ownEntry,
          verified: into.verified || from.verified,
          bio: into.bio ?? from.bio,
          origin: into.origin ?? from.origin,
          websiteUrl: into.websiteUrl ?? from.websiteUrl,
          bornYear: years.bornYear,
          diedYear: years.diedYear,
          ...(takesPhoto && {
            photoUrl: from.photoUrl,
            photoKey: from.photoKey,
          }),
        })
        .where(eq(writers.id, intoId));
      return takesPhoto ? null : from.photoKey;
    });
    return { writer: await this.details(intoId), unusedKey };
  }

  /** Deletes a writer no song credits (409 otherwise). Returns their photo's storage key. */
  async remove(id: string): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      // Locked, so no song can start crediting them meanwhile.
      const [writer] = await tx
        .select({ photoKey: writers.photoKey })
        .from(writers)
        .where(eq(writers.id, id))
        .for('update');
      if (!writer) throw new NotFoundException('Writer not found');
      const credits =
        (await tx.$count(songWriters, eq(songWriters.writerId, id))) +
        (await tx.$count(
          catalogSongWriters,
          eq(catalogSongWriters.writerId, id),
        ));
      if (credits) {
        throw new ConflictException(
          'Songs still credit this author. Merge them into another author instead',
        );
      }
      await tx.delete(writers).where(eq(writers.id, id));
      return writer.photoKey;
    });
  }

  /* ---------------------------- credits ---------------------------- */

  /**
   * Replaces a song's credits. Each credit is the user themselves, the song's
   * band, an existing writer by id, or a name to find or create. A writer listed twice keeps its first role.
   */
  async setCredits(
    runner: Runner,
    songId: string,
    userId: string,
    credits: CreditInput[],
  ) {
    const [song] = await runner
      .select({ bandId: songs.bandId })
      .from(songs)
      .where(eq(songs.id, songId));
    const ids = await this.resolveCredits(
      runner,
      userId,
      credits,
      song?.bandId,
    );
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
    /** The band whose song it is, for `{ band: true }`. */
    bandId?: string | null,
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
      const writerId = await this.resolveCredit(runner, userId, credit, bandId);
      if (!ids.some((c) => c.writerId === writerId))
        ids.push({ writerId, role: credit.role });
    }
    return ids;
  }

  private async resolveCredit(
    runner: Runner,
    userId: string,
    credit: CreditInput,
    bandId: string | null | undefined,
  ): Promise<string> {
    if ('me' in credit) return this.ownWriterId({ userId }, userId, runner);
    if ('band' in credit) {
      if (!bandId) {
        throw new BadRequestException(
          "writers: Only a band's own songs can be composed by the band",
        );
      }
      return this.ownWriterId({ bandId }, userId, runner);
    }
    if ('writerId' in credit) return credit.writerId;
    return (await this.findOrCreate(credit.name, userId, runner)).writer.id;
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
        photoUrl,
        verified: writers.verified,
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
        photoUrl,
        verified: writers.verified,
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
