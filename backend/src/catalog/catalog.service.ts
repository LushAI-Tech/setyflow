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
  eq,
  exists,
  ilike,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { BandsService } from '../bands/bands.service.js';
import {
  catalogSongs,
  catalogSongWriters,
  songs,
  writers,
} from '../db/schema.js';
import { containsPattern, escapeLike } from '../db/search.js';
import type {
  CatalogSong,
  CatalogStatus,
  Database,
  Song,
} from '../db/types.js';
import { type SongCredit, WritersService } from '../writers/writers.service.js';
import type {
  AddFromCatalogDto,
  AdminListCatalogQuery,
  CreateCatalogSongDto,
  UpdateCatalogSongDto,
} from './catalog.schemas.js';

/** What every user sees of a published catalog song. */
export interface PublicCatalogSong {
  id: string;
  title: string;
  originalArtist: string | null;
  year: number | null;
  key: string | null;
  bpm: number | null;
  timeSignature: string | null;
  durationSec: number | null;
  referenceUrl: string | null;
  publicDomain: boolean;
  chart: string | null;
  writers: SongCredit[];
}

/** What admins see: everything, including review state and provenance. */
export type AdminCatalogSong = CatalogSong & { writers: SongCredit[] };

const SEARCH_LIMIT = 25;
const ADMIN_LIST_LIMIT = 200;

/**
 * The global song catalog: shared facts about well-known songs. Anyone signed
 * in can search published entries and add one to a library (as a private
 * copy); admins curate entries and review the importer's drafts.
 */
@Injectable()
export class CatalogService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly bands: BandsService,
    private readonly writers: WritersService,
  ) {}

  /** Published songs matching title, original artist or writer; exact and prefix title matches first. */
  async search(q: string | undefined): Promise<PublicCatalogSong[]> {
    const rows = await this.query('published', q, SEARCH_LIMIT);
    return (await this.withWriters(rows)).map(toPublic);
  }

  /** Copies a published catalog song into a library you use. 201 with the new song. */
  async addToLibrary(
    catalogSongId: string,
    userId: string,
    dto: AddFromCatalogDto,
  ): Promise<Song & { writers: SongCredit[] }> {
    const [entry] = await this.db
      .select()
      .from(catalogSongs)
      .where(
        and(
          eq(catalogSongs.id, catalogSongId),
          eq(catalogSongs.status, 'published'),
        ),
      );
    if (!entry) throw new NotFoundException('Catalog song not found');
    const bandId = dto.bandId ?? null;
    if (bandId) await this.bands.requireRole(bandId, userId);

    return this.db.transaction(async (tx) => {
      const [song] = await tx
        .insert(songs)
        .values({
          title: entry.title,
          artist: entry.originalArtist,
          key: entry.key,
          bpm: entry.bpm,
          timeSignature: entry.timeSignature,
          durationSec: entry.durationSec,
          referenceUrl: entry.referenceUrl,
          chart: entry.publicDomain ? entry.chart : null,
          catalogSongId: entry.id,
          ...(bandId ? { bandId } : { ownerUserId: userId }),
        })
        .returning();
      const credits =
        (await this.writers.catalogCreditsFor([entry.id], tx)).get(entry.id) ??
        [];
      if (credits.length) {
        await this.writers.setCredits(
          tx,
          song.id,
          userId,
          credits.map((c) => ({ writerId: c.id, role: c.role })),
        );
      }
      return { ...song, writers: credits };
    });
  }

  /* ---------------------------- admin ---------------------------- */

  async adminList(query: AdminListCatalogQuery): Promise<AdminCatalogSong[]> {
    return this.withWriters(
      await this.query(query.status, query.q, ADMIN_LIST_LIMIT),
    );
  }

  /** How many entries are in each state, for the admin tabs. */
  async adminCounts(): Promise<Record<CatalogStatus, number>> {
    const rows = await this.db
      .select({ status: catalogSongs.status, n: sql<number>`count(*)::int` })
      .from(catalogSongs)
      .groupBy(catalogSongs.status);
    const counts = { draft: 0, published: 0, rejected: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  /** Admin-entered songs publish immediately. */
  async create(
    userId: string,
    dto: CreateCatalogSongDto,
  ): Promise<AdminCatalogSong> {
    const { writers: credits, allowDuplicate, ...fields } = dto;
    if (!allowDuplicate)
      await this.assertNotPublished(fields.title, fields.originalArtist);
    const entry = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(catalogSongs)
        .values({
          ...fields,
          status: 'published',
          source: 'admin',
          createdBy: userId,
          reviewedBy: userId,
          reviewedAt: new Date(),
        })
        .returning();
      if (credits?.length)
        await this.writers.setCatalogCredits(tx, row.id, userId, credits);
      return row;
    });
    return (await this.withWriters([entry]))[0];
  }

  /** Edits, publishes (`status: 'published'`) or rejects an entry. */
  async update(
    id: string,
    userId: string,
    dto: UpdateCatalogSongDto,
  ): Promise<AdminCatalogSong> {
    const current = await this.requireEntry(id);
    const { writers: credits, allowDuplicate, status, ...fields } = dto;
    // Un-marking public domain drops the chart rather than failing.
    if (fields.publicDomain === false && fields.chart === undefined)
      fields.chart = null;
    const next = { ...current, ...stripUndefined(fields) };
    if (next.chart && !next.publicDomain) {
      throw new BadRequestException(
        'chart: Only public-domain songs can include lyrics and chords',
      );
    }

    const publishing =
      (status ?? current.status) === 'published' &&
      (status !== undefined ||
        fields.title !== undefined ||
        fields.originalArtist !== undefined);
    if (publishing && !allowDuplicate)
      await this.assertNotPublished(next.title, next.originalArtist, id);

    const review =
      status && status !== current.status
        ? { status, reviewedBy: userId, reviewedAt: new Date() }
        : {};
    const changes = { ...stripUndefined(fields), ...review };

    const entry = await this.db.transaction(async (tx) => {
      if (credits)
        await this.writers.setCatalogCredits(tx, id, userId, credits);
      const [row] = await tx
        .update(catalogSongs)
        .set(Object.keys(changes).length ? changes : { updatedAt: new Date() })
        .where(eq(catalogSongs.id, id))
        .returning();
      return row;
    });
    return (await this.withWriters([entry]))[0];
  }

  /** Library songs added from it keep their data (their link is cleared). */
  async remove(id: string): Promise<void> {
    await this.requireEntry(id);
    await this.db.delete(catalogSongs).where(eq(catalogSongs.id, id));
  }

  /* ---------------------------- helpers ---------------------------- */

  private async requireEntry(id: string): Promise<CatalogSong> {
    const [entry] = await this.db
      .select()
      .from(catalogSongs)
      .where(eq(catalogSongs.id, id));
    if (!entry) throw new NotFoundException('Catalog song not found');
    return entry;
  }

  /** 409 when a published entry has the same title and original artist (ignoring case). */
  private async assertNotPublished(
    title: string,
    originalArtist: string | null | undefined,
    exceptId?: string,
  ) {
    const conditions: (SQL | undefined)[] = [
      eq(catalogSongs.status, 'published'),
      eq(sql`lower(${catalogSongs.title})`, title.trim().toLowerCase()),
      originalArtist
        ? eq(
            sql`lower(${catalogSongs.originalArtist})`,
            originalArtist.trim().toLowerCase(),
          )
        : sql`${catalogSongs.originalArtist} is null`,
      exceptId ? ne(catalogSongs.id, exceptId) : undefined,
    ];
    const [dupe] = await this.db
      .select({ id: catalogSongs.id })
      .from(catalogSongs)
      .where(and(...conditions))
      .limit(1);
    if (dupe) throw new ConflictException('title: Already in the catalog');
  }

  private query(status: CatalogStatus, q: string | undefined, limit: number) {
    const term = q?.trim().replace(/\s+/g, ' ') ?? '';
    const lowered = term.toLowerCase();
    const where = term
      ? and(
          eq(catalogSongs.status, status),
          or(
            ilike(catalogSongs.title, containsPattern(term)),
            ilike(catalogSongs.originalArtist, containsPattern(term)),
            exists(
              this.db
                .select({ one: sql`1` })
                .from(catalogSongWriters)
                .innerJoin(writers, eq(writers.id, catalogSongWriters.writerId))
                .where(
                  and(
                    eq(catalogSongWriters.catalogSongId, catalogSongs.id),
                    ilike(writers.name, containsPattern(term)),
                  ),
                ),
            ),
          ),
        )
      : eq(catalogSongs.status, status);
    return this.db
      .select()
      .from(catalogSongs)
      .where(where)
      .orderBy(
        ...(term
          ? [
              sql`case when lower(${catalogSongs.title}) = ${lowered} then 0 when lower(${catalogSongs.title}) like ${escapeLike(lowered) + '%'} then 1 else 2 end`,
            ]
          : []),
        asc(sql`lower(${catalogSongs.title})`),
        asc(catalogSongs.createdAt),
      )
      .limit(limit);
  }

  private async withWriters(rows: CatalogSong[]): Promise<AdminCatalogSong[]> {
    const credits = await this.writers.catalogCreditsFor(rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, writers: credits.get(r.id) ?? [] }));
  }
}

function toPublic(entry: AdminCatalogSong): PublicCatalogSong {
  return {
    id: entry.id,
    title: entry.title,
    originalArtist: entry.originalArtist,
    year: entry.year,
    key: entry.key,
    bpm: entry.bpm,
    timeSignature: entry.timeSignature,
    durationSec: entry.durationSec,
    referenceUrl: entry.referenceUrl,
    publicDomain: entry.publicDomain,
    chart: entry.publicDomain ? entry.chart : null,
    writers: entry.writers,
  };
}

function stripUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}
