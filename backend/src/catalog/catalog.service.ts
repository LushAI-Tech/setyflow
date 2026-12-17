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
  exists,
  ilike,
  isNull,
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
  SongTheme,
} from '../db/types.js';
import { type SongCredit, WritersService } from '../writers/writers.service.js';
import { SongLinksService } from '../song-links/song-links.service.js';
import type {
  AddFromCatalogDto,
  AdminListCatalogQuery,
  CatalogFromLinkDto,
  CatalogSort,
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
  theme: SongTheme | null;
  durationSec: number | null;
  referenceUrl: string | null;
  publicDomain: boolean;
  chart: string | null;
  writers: SongCredit[];
}

/** What admins see: everything, including review state and provenance. */
export type AdminCatalogSong = CatalogSong & { writers: SongCredit[] };

/** A song library: a band's, or a person's own. */
export type Library = { bandId: string } | { ownerUserId: string };

/** The database or a transaction. */
type Runner = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

const SEARCH_LIMIT = 25;

/**
 * The global song catalog: shared facts about well-known songs. Anyone signed
 * in can search published entries and add one to a library (as a private
 * copy); admins curate entries and review the importer's drafts.
 */
/** Ends with the id: songs can share a time or title, and pages need a fixed order. */
function adminOrder(sort: CatalogSort): SQL[] {
  const title = sql`lower(${catalogSongs.title})`;
  const added = sql`coalesce(${catalogSongs.reviewedAt}, ${catalogSongs.createdAt})`;
  const first: Record<CatalogSort, SQL[]> = {
    newest: [desc(added)],
    oldest: [asc(added)],
    title: [],
    title_desc: [desc(title)],
    // Songs without an artist come last.
    artist: [sql`lower(${catalogSongs.originalArtist}) asc nulls last`],
    updated: [desc(catalogSongs.updatedAt)],
  };
  return [...first[sort], asc(title), asc(catalogSongs.id)];
}

@Injectable()
export class CatalogService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly bands: BandsService,
    private readonly writers: WritersService,
    private readonly links: SongLinksService,
  ) {}

  /** Published songs matching title, original artist or writer; exact and prefix title matches first. */
  async search(
    q: string | undefined,
    theme?: SongTheme,
  ): Promise<PublicCatalogSong[]> {
    const rows = await this.query('published', q, SEARCH_LIMIT, theme);
    return (await this.withWriters(rows)).map(toPublic);
  }

  /**
   * Copies a published catalog song into a library you use. 201 with the new
   * song; 409 if the library already has it (see `findInLibrary`).
   */
  async addToLibrary(
    catalogSongId: string,
    userId: string,
    dto: AddFromCatalogDto,
  ): Promise<Song & { writers: SongCredit[] }> {
    const entry = await this.requirePublished(catalogSongId);
    const bandId = dto.bandId ?? null;
    if (bandId) await this.bands.requireRole(bandId, userId);
    const library: Library = bandId ? { bandId } : { ownerUserId: userId };
    if (await this.findInLibrary(entry, library)) {
      throw new ConflictException('This song is already in that library');
    }
    return this.db.transaction((tx) =>
      this.copyInto(tx, entry, library, userId),
    );
  }

  /**
   * A song of `library` (archived ones too) that is this catalog entry: one
   * added from it, or one with the same title and original artist, ignoring
   * case and surrounding spaces (a copy from another library, or typed in).
   */
  private async findInLibrary(
    entry: CatalogSong,
    library: Library,
  ): Promise<string | null> {
    const norm = (column: typeof songs.title | typeof songs.artist) =>
      sql`coalesce(lower(trim(${column})), '')`;
    const [match] = await this.db
      .select({ id: songs.id })
      .from(songs)
      .where(
        and(
          'bandId' in library
            ? eq(songs.bandId, library.bandId)
            : eq(songs.ownerUserId, library.ownerUserId),
          or(
            eq(songs.catalogSongId, entry.id),
            and(
              eq(norm(songs.title), entry.title.trim().toLowerCase()),
              eq(
                norm(songs.artist),
                entry.originalArtist?.trim().toLowerCase() ?? '',
              ),
            ),
          ),
        ),
      )
      .limit(1);
    return match?.id ?? null;
  }

  /**
   * The library's song for a published catalog entry: its active copy if it
   * already has one, else a new copy. The caller checks access to the
   * library; pass a transaction to make the copy part of a larger write.
   */
  async librarySongFor(
    catalogSongId: string,
    library: Library,
    userId: string,
    runner: Runner = this.db,
  ): Promise<Song> {
    const entry = await this.requirePublished(catalogSongId, runner);
    const [existing] = await runner
      .select()
      .from(songs)
      .where(
        and(
          eq(songs.catalogSongId, entry.id),
          'bandId' in library
            ? eq(songs.bandId, library.bandId)
            : eq(songs.ownerUserId, library.ownerUserId),
          isNull(songs.archivedAt),
        ),
      )
      .orderBy(asc(songs.createdAt))
      .limit(1);
    return existing ?? this.copyInto(runner, entry, library, userId);
  }

  private async requirePublished(
    catalogSongId: string,
    runner: Runner = this.db,
  ): Promise<CatalogSong> {
    const [entry] = await runner
      .select()
      .from(catalogSongs)
      .where(
        and(
          eq(catalogSongs.id, catalogSongId),
          eq(catalogSongs.status, 'published'),
        ),
      );
    if (!entry) throw new NotFoundException('Catalog song not found');
    return entry;
  }

  /** A private copy of the entry, with its writing credits, in `library`. */
  private async copyInto(
    runner: Runner,
    entry: CatalogSong,
    library: Library,
    userId: string,
  ): Promise<Song & { writers: SongCredit[] }> {
    const [song] = await runner
      .insert(songs)
      .values({
        title: entry.title,
        artist: entry.originalArtist,
        key: entry.key,
        bpm: entry.bpm,
        timeSignature: entry.timeSignature,
        theme: entry.theme,
        durationSec: entry.durationSec,
        referenceUrl: entry.referenceUrl,
        chart: entry.publicDomain ? entry.chart : null,
        catalogSongId: entry.id,
        ...library,
      })
      .returning();
    const credits =
      (await this.writers.catalogCreditsFor([entry.id], runner)).get(
        entry.id,
      ) ?? [];
    if (credits.length) {
      await this.writers.setCredits(
        runner,
        song.id,
        userId,
        credits.map((c) => ({ writerId: c.id, role: c.role })),
      );
    }
    return { ...song, writers: credits };
  }

  /* ---------------------------- admin ---------------------------- */

  /** One page of a status, and how many songs match in all. */
  async adminList({
    status,
    q,
    sort = status === 'published' ? 'newest' : 'title',
    limit,
    offset,
  }: AdminListCatalogQuery): Promise<{
    songs: AdminCatalogSong[];
    total: number;
  }> {
    const [rows, total] = await Promise.all([
      this.db
        .select()
        .from(catalogSongs)
        .where(this.matching(status, q))
        .orderBy(...adminOrder(sort))
        .limit(limit)
        .offset(offset),
      this.db.$count(catalogSongs, this.matching(status, q)),
    ]);
    return { songs: await this.withWriters(rows), total };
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

  /** Publishes the song on a web page: its details and link, and its lyrics if public domain. */
  async createFromLink(
    userId: string,
    { url, publicDomain }: CatalogFromLinkDto,
  ): Promise<AdminCatalogSong> {
    const { artist, key, theme, chart, ...found } = await this.links.read(url);
    return this.create(userId, {
      ...found,
      originalArtist: artist ?? undefined,
      key: key ?? undefined,
      theme: theme ?? undefined,
      publicDomain,
      chart: publicDomain ? chart : undefined,
      allowDuplicate: false,
    });
  }

  /** One entry, whatever its status, with its writers. */
  async adminGet(id: string): Promise<AdminCatalogSong> {
    return (await this.withWriters([await this.requireEntry(id)]))[0];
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

  private matching(
    status: CatalogStatus,
    q: string | undefined,
    theme?: SongTheme,
  ): SQL | undefined {
    const term = searchTerm(q);
    const ofStatus = and(
      eq(catalogSongs.status, status),
      theme ? eq(catalogSongs.theme, theme) : undefined,
    );
    return term
      ? and(
          ofStatus,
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
      : ofStatus;
  }

  private query(
    status: CatalogStatus,
    q: string | undefined,
    limit: number,
    theme?: SongTheme,
  ) {
    const term = searchTerm(q);
    const lowered = term.toLowerCase();
    return this.db
      .select()
      .from(catalogSongs)
      .where(this.matching(status, q, theme))
      .orderBy(
        ...(term
          ? [
              sql`case when lower(${catalogSongs.title}) = ${lowered} then 0 when lower(${catalogSongs.title}) like ${escapeLike(lowered) + '%'} then 1 else 2 end`,
            ]
          : []),
        asc(sql`lower(${catalogSongs.title})`),
        asc(catalogSongs.createdAt),
        asc(catalogSongs.id),
      )
      .limit(limit);
  }

  private async withWriters(rows: CatalogSong[]): Promise<AdminCatalogSong[]> {
    const credits = await this.writers.catalogCreditsFor(rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, writers: credits.get(r.id) ?? [] }));
  }
}

const searchTerm = (q: string | undefined) =>
  q?.trim().replace(/\s+/g, ' ') ?? '';

function toPublic(entry: AdminCatalogSong): PublicCatalogSong {
  return {
    id: entry.id,
    title: entry.title,
    originalArtist: entry.originalArtist,
    year: entry.year,
    key: entry.key,
    bpm: entry.bpm,
    timeSignature: entry.timeSignature,
    theme: entry.theme,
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
