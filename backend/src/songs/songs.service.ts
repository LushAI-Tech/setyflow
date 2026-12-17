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
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { BandsService } from '../bands/bands.service.js';
import { isForeignKeyViolation } from '../db/errors.js';
import {
  bandMembers,
  catalogSongs,
  songs,
  songWriters,
  writers,
} from '../db/schema.js';
import { containsPattern } from '../db/search.js';
import type { Database, Song } from '../db/types.js';
import { type SongCredit, WritersService } from '../writers/writers.service.js';
import { SongLinksService } from '../song-links/song-links.service.js';
import type {
  AddSongFromLinkDto,
  CopySongDto,
  CreateSongDto,
  ListSongsQuery,
  UpdateSongDto,
} from './songs.schemas.js';

/** A song as the API returns it: its row plus its writing credits. */
export type SongWithWriters = Song & { writers: SongCredit[] };

/**
 * Song libraries: a band's (any member may read and edit) or a person's own.
 * Setlist guests see songs only through the setlists shared with them, never
 * through these routes.
 */
@Injectable()
export class SongsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly bands: BandsService,
    private readonly writers: WritersService,
    private readonly links: SongLinksService,
  ) {}

  /**
   * The library filter for `bandId` (band library), `all` (the user's
   * personal library plus every band they're in) or the user's personal one.
   */
  private async libraryFilter(
    userId: string,
    bandId?: string,
    all = false,
  ): Promise<SQL> {
    if (bandId) {
      await this.bands.requireRole(bandId, userId);
      return eq(songs.bandId, bandId);
    }
    if (all) {
      return or(
        eq(songs.ownerUserId, userId),
        inArray(
          songs.bandId,
          this.db
            .select({ bandId: bandMembers.bandId })
            .from(bandMembers)
            .where(eq(bandMembers.userId, userId)),
        ),
      )!;
    }
    return eq(songs.ownerUserId, userId);
  }

  /** "The song has a credit matching `where`." */
  private creditWhere(where: SQL): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(songWriters)
        .innerJoin(writers, eq(writers.id, songWriters.writerId))
        .where(and(eq(songWriters.songId, songs.id), where)),
    );
  }

  private async withWriters(rows: Song[]): Promise<SongWithWriters[]> {
    const credits = await this.writers.creditsFor(rows.map((s) => s.id));
    return rows.map((song) => ({
      ...song,
      writers: credits.get(song.id) ?? [],
    }));
  }

  async list(
    userId: string,
    query: ListSongsQuery,
  ): Promise<SongWithWriters[]> {
    const filters: SQL[] = [
      await this.libraryFilter(userId, query.bandId, query.library === 'all'),
    ];
    if (query.archived === 'active') filters.push(isNull(songs.archivedAt));
    if (query.archived === 'archived')
      filters.push(isNotNull(songs.archivedAt));
    if (query.writerId)
      filters.push(this.creditWhere(eq(writers.id, query.writerId)));
    if (query.q) {
      const pattern = containsPattern(query.q);
      filters.push(
        or(
          ilike(songs.title, pattern),
          ilike(songs.artist, pattern),
          this.creditWhere(ilike(writers.name, pattern)),
        )!,
      );
    }
    // The id breaks title ties, so pages never repeat or skip a song.
    const ordered = this.db
      .select()
      .from(songs)
      .where(and(...filters))
      .orderBy(asc(sql`lower(${songs.title})`), asc(songs.id));
    const rows = query.limit
      ? await ordered.limit(query.limit).offset(query.offset)
      : await ordered;
    return this.withWriters(rows);
  }

  async create(userId: string, dto: CreateSongDto): Promise<SongWithWriters> {
    const { bandId, writers: credits, ...fields } = dto;
    if (bandId) await this.bands.requireRole(bandId, userId);
    const song = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(songs)
        .values({
          ...fields,
          ...(bandId ? { bandId } : { ownerUserId: userId }),
        })
        .returning();
      if (credits?.length)
        await this.writers.setCredits(tx, row.id, userId, credits);
      return row;
    });
    return (await this.withWriters([song]))[0];
  }

  /** 409 if the library already has the song: from the same page, or with the same title and artist. */
  async addFromLink(
    userId: string,
    { url, bandId }: AddSongFromLinkDto,
  ): Promise<SongWithWriters> {
    // Checks access too, before anything is fetched.
    const library = await this.libraryFilter(userId, bandId ?? undefined);
    const found = await this.links.read(url);
    const [same] = await this.db
      .select({ title: songs.title })
      .from(songs)
      .where(
        and(
          library,
          or(
            eq(songs.referenceUrl, found.referenceUrl),
            and(
              eq(sql`lower(trim(${songs.title}))`, found.title.toLowerCase()),
              eq(
                sql`coalesce(lower(trim(${songs.artist})), '')`,
                found.artist?.toLowerCase() ?? '',
              ),
            ),
          ),
        ),
      )
      .limit(1);
    if (same)
      throw new ConflictException(
        `url: “${same.title}” is already in that library`,
      );
    return this.create(userId, {
      ...found,
      artist: found.artist ?? undefined,
      key: found.key ?? undefined,
      theme: found.theme ?? undefined,
      bandId: bandId ?? undefined,
    });
  }

  /** The song row if the user can use its library, else 404. */
  private async requireSong(songId: string, userId: string): Promise<Song> {
    const [song] = await this.db
      .select()
      .from(songs)
      .where(eq(songs.id, songId));
    if (!song) throw new NotFoundException('Song not found');
    if (song.bandId) {
      const role = await this.bands.roleOf(song.bandId, userId);
      if (!role) throw new NotFoundException('Song not found');
    } else if (song.ownerUserId !== userId) {
      throw new NotFoundException('Song not found');
    }
    return song;
  }

  async get(songId: string, userId: string): Promise<SongWithWriters> {
    return (
      await this.withWriters([await this.requireSong(songId, userId)])
    )[0];
  }

  async update(
    songId: string,
    userId: string,
    dto: UpdateSongDto,
  ): Promise<SongWithWriters> {
    const current = await this.requireSong(songId, userId);
    const { archived, writers: credits, ...fields } = dto;
    const archivedAt =
      archived === undefined
        ? undefined
        : archived
          ? (current.archivedAt ?? new Date())
          : null;
    const changes = {
      ...fields,
      ...(archivedAt !== undefined ? { archivedAt } : {}),
    };
    const song = await this.db.transaction(async (tx) => {
      if (credits) await this.writers.setCredits(tx, songId, userId, credits);
      // Touch updated_at even when only the credits changed.
      const [row] = await tx
        .update(songs)
        .set(Object.keys(changes).length ? changes : { updatedAt: new Date() })
        .where(eq(songs.id, songId))
        .returning();
      return row;
    });
    return (await this.withWriters([song]))[0];
  }

  /**
   * Copies a song into another library the user can use (a band they're in,
   * or their personal one): every field and the writing credits, as a new,
   * independent, active song. 400 when the target is the song's own library.
   */
  async copy(
    songId: string,
    userId: string,
    dto: CopySongDto,
  ): Promise<SongWithWriters> {
    const source = await this.requireSong(songId, userId);
    const bandId = dto.bandId ?? null;
    if (bandId) await this.bands.requireRole(bandId, userId);
    const sameLibrary = bandId
      ? source.bandId === bandId
      : source.ownerUserId === userId;
    if (sameLibrary) {
      throw new BadRequestException(
        'bandId: The song is already in that library',
      );
    }

    const copy = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(songs)
        .values({
          title: source.title,
          artist: source.artist,
          key: source.key,
          bpm: source.bpm,
          timeSignature: source.timeSignature,
          durationSec: source.durationSec,
          capo: source.capo,
          tuning: source.tuning,
          theme: source.theme,
          chart: source.chart,
          referenceUrl: source.referenceUrl,
          tags: source.tags,
          notes: source.notes,
          // Still the same catalog song, so "already in this library" checks see it.
          catalogSongId: source.catalogSongId,
          ...(bandId ? { bandId } : { ownerUserId: userId }),
        })
        .returning();
      const credits =
        (await this.writers.creditsFor([songId], tx)).get(songId) ?? [];
      if (credits.length) {
        await this.writers.setCredits(
          tx,
          row.id,
          userId,
          credits.map((c) => ({ writerId: c.id, role: c.role })),
        );
      }
      return row;
    });
    return (await this.withWriters([copy]))[0];
  }

  /**
   * Puts the catalog's current details back on a song added from it: title,
   * artist, key, BPM, time signature, theme, length, reference link and
   * writers, and the chart when the catalog has one (public-domain songs).
   * The library's own fields (capo, tuning, tags, notes) stay. 400 when the
   * song wasn't added from the catalog, 404 when that entry is no longer
   * published.
   */
  async syncFromCatalog(
    songId: string,
    userId: string,
  ): Promise<SongWithWriters> {
    const current = await this.requireSong(songId, userId);
    if (!current.catalogSongId) {
      throw new BadRequestException('This song wasn’t added from the catalog');
    }
    const [entry] = await this.db
      .select()
      .from(catalogSongs)
      .where(
        and(
          eq(catalogSongs.id, current.catalogSongId),
          eq(catalogSongs.status, 'published'),
        ),
      );
    if (!entry) {
      throw new NotFoundException('This song is no longer in the catalog');
    }

    const song = await this.db.transaction(async (tx) => {
      const credits =
        (await this.writers.catalogCreditsFor([entry.id], tx)).get(entry.id) ??
        [];
      await this.writers.setCredits(
        tx,
        songId,
        userId,
        credits.map((c) => ({ writerId: c.id, role: c.role })),
      );
      const [row] = await tx
        .update(songs)
        .set({
          title: entry.title,
          artist: entry.originalArtist,
          key: entry.key,
          bpm: entry.bpm,
          timeSignature: entry.timeSignature,
          theme: entry.theme,
          durationSec: entry.durationSec,
          referenceUrl: entry.referenceUrl,
          // Without a catalog chart (not public domain), the library's own one stays.
          ...(entry.publicDomain ? { chart: entry.chart } : {}),
          updatedAt: new Date(),
        })
        .where(eq(songs.id, songId))
        .returning();
      return row;
    });
    return (await this.withWriters([song]))[0];
  }

  /** Deletes a song that no setlist uses; otherwise 409 (archive it instead). */
  async remove(songId: string, userId: string): Promise<void> {
    await this.requireSong(songId, userId);
    try {
      await this.db.delete(songs).where(eq(songs.id, songId));
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new ConflictException(
          'This song is used in a setlist. Archive it instead.',
        );
      }
      throw error;
    }
  }
}
