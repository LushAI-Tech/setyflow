import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { randomBytes } from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { BandsService } from '../bands/bands.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { isUniqueViolation } from '../db/errors.js';
import { containsPattern } from '../db/search.js';
import {
  bandMembers,
  bands,
  setlistItems,
  setlists,
  setlistMemberOverrides,
  setlistShares,
  songs,
  songWriters,
  users,
  writers,
} from '../db/schema.js';
import type { Database, Setlist, SetlistItem, Song } from '../db/types.js';
import { PeopleSearch } from '../users/people-search.js';
import { maskEmail, UsersRepository } from '../users/users.repository.js';
import { type SongCredit, WritersService } from '../writers/writers.service.js';
import {
  roleFromBand,
  SetlistAccess,
  type SetlistRole,
  strongest,
} from './setlist-access.service.js';
import {
  type CreateItemDto,
  type CreateSetlistDto,
  type CreateShareDto,
  type DuplicateSetlistDto,
  type ReorderItemsDto,
  SONG_ONLY_FIELDS,
  TIMED_TYPES,
  type UpdateItemDto,
  type UpdateSetlistDto,
  type UpdateShareDto,
} from './setlists.schemas.js';
import { LiveSyncHub } from './live-sync.hub.js';
import { effectiveStatus, today } from './setlist-status.js';

/** How the user reaches a setlist in "my setlists". */
export type SetlistSource = 'personal' | 'band' | 'shared';

/** The song fields a setlist shows (viewers included); not the library's bookkeeping. */
const songColumns = {
  id: songs.id,
  title: songs.title,
  artist: songs.artist,
  key: songs.key,
  bpm: songs.bpm,
  timeSignature: songs.timeSignature,
  durationSec: songs.durationSec,
  capo: songs.capo,
  tuning: songs.tuning,
  chart: songs.chart,
  referenceUrl: songs.referenceUrl,
  archivedAt: songs.archivedAt,
};
/** An item's library song, with its writing credits. */
type ItemSong = Pick<Song, keyof typeof songColumns> & {
  writers: SongCredit[];
};

/** An item with its library song and the values to perform (override, else song default). */
function withEffective(item: SetlistItem, song: ItemSong | null) {
  return {
    ...item,
    song,
    effective: {
      title: item.title ?? song?.title ?? null,
      key: item.key ?? song?.key ?? null,
      bpm: item.bpm ?? song?.bpm ?? null,
      durationSec: item.durationSec ?? song?.durationSec ?? null,
      capo: item.capo ?? song?.capo ?? null,
      tuning: item.tuning ?? song?.tuning ?? null,
    },
  };
}
type ItemView = ReturnType<typeof withEffective>;

/**
 * Length of each set (split at `set_divider`; the encore marker starts its own
 * section) and of the whole show. Songs and breaks without a duration count
 * as `unknownCount` so the UI can say "45 min + 2 unknown".
 */
function summarize(items: ItemView[]) {
  type Section = {
    title: string | null;
    durationSec: number;
    songCount: number;
    unknownCount: number;
  };
  const sections: Section[] = [];
  let current: Section = {
    title: null,
    durationSec: 0,
    songCount: 0,
    unknownCount: 0,
  };
  const flush = () => {
    if (
      current.songCount ||
      current.durationSec ||
      current.unknownCount ||
      current.title
    ) {
      sections.push(current);
    }
  };
  for (const item of items) {
    if (item.type === 'set_divider' || item.type === 'encore') {
      flush();
      current = {
        title: item.title ?? (item.type === 'encore' ? 'Encore' : null),
        durationSec: 0,
        songCount: 0,
        unknownCount: 0,
      };
      continue;
    }
    if (item.type === 'song') current.songCount++;
    if (TIMED_TYPES.includes(item.type)) {
      if (item.effective.durationSec == null) current.unknownCount++;
      else current.durationSec += item.effective.durationSec;
    }
  }
  flush();
  return {
    sections,
    totalDurationSec: sections.reduce((s, x) => s + x.durationSec, 0),
    songCount: sections.reduce((s, x) => s + x.songCount, 0),
    unknownCount: sections.reduce((s, x) => s + x.unknownCount, 0),
  };
}

@Injectable()
export class SetlistsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly access: SetlistAccess,
    private readonly bands: BandsService,
    private readonly catalog: CatalogService,
    private readonly users: UsersRepository,
    private readonly people: PeopleSearch,
    private readonly writers: WritersService,
    private readonly live: LiveSyncHub,
  ) {}

  /* ---------------- setlists ---------------- */

  /**
   * "My setlists": personal ones I own, my bands' setlists, and setlists
   * shared with me or with a band I'm in. Each once, with my strongest role.
   */
  async list(userId: string) {
    const myBands = await this.db
      .select({ bandId: bandMembers.bandId, role: bandMembers.role })
      .from(bandMembers)
      .where(eq(bandMembers.userId, userId));
    const myBandIds = myBands.map((b) => b.bandId);
    const bandRole = new Map(myBands.map((b) => [b.bandId, b.role]));

    // My own access to some of my bands' setlists, in place of their default.
    const overrides = new Map(
      (
        await this.db
          .select({
            setlistId: setlistMemberOverrides.setlistId,
            access: setlistMemberOverrides.access,
          })
          .from(setlistMemberOverrides)
          .where(eq(setlistMemberOverrides.userId, userId))
      ).map((o) => [o.setlistId, o.access]),
    );

    const shareGrantees = [eq(setlistShares.userId, userId)];
    if (myBandIds.length)
      shareGrantees.push(inArray(setlistShares.bandId, myBandIds));
    const shares = await this.db
      .select({ setlistId: setlistShares.setlistId, role: setlistShares.role })
      .from(setlistShares)
      .where(or(...shareGrantees));
    const shareRoles = new Map<string, SetlistRole[]>();
    for (const s of shares)
      shareRoles.set(s.setlistId, [
        ...(shareRoles.get(s.setlistId) ?? []),
        s.role,
      ]);

    const reach = [eq(setlists.ownerUserId, userId)];
    if (myBandIds.length) reach.push(inArray(setlists.bandId, myBandIds));
    if (shareRoles.size)
      reach.push(inArray(setlists.id, [...shareRoles.keys()]));

    const rows = await this.db
      .select({
        setlist: setlists,
        bandName: bands.name,
        itemCount: sql<number>`(select count(*)::int from ${setlistItems} si where si.setlist_id = ${setlists.id})`,
      })
      .from(setlists)
      .leftJoin(bands, eq(bands.id, setlists.bandId))
      .where(or(...reach))
      .orderBy(
        sql`${setlists.eventDate} desc nulls last`,
        desc(setlists.updatedAt),
      );

    const on = today();
    const listed = rows.map(({ setlist, bandName, itemCount }) => {
      const own: SetlistRole | null =
        setlist.ownerUserId === userId
          ? 'owner'
          : setlist.bandId && bandRole.has(setlist.bandId)
            ? roleFromBand(
                bandRole.get(setlist.bandId)!,
                overrides.get(setlist.id) ?? setlist.memberAccess,
              )
            : null;
      const source: SetlistSource = own
        ? setlist.ownerUserId === userId
          ? 'personal'
          : 'band'
        : 'shared';
      return {
        ...setlist,
        status: effectiveStatus(setlist, on),
        // The public link is managed from the setlist itself, by its owners.
        publicToken: undefined,
        bandName,
        itemCount,
        myRole: strongest([own, ...(shareRoles.get(setlist.id) ?? [])]),
        source,
      };
    });
    // A band setlist kept from its members (and not shared with me) isn't mine to see.
    return listed.flatMap((s) =>
      s.myRole ? [{ ...s, myRole: s.myRole }] : [],
    );
  }

  async create(userId: string, dto: CreateSetlistDto) {
    const { bandId, ...fields } = dto;
    if (bandId) await this.bands.requireRole(bandId, userId);
    const [setlist] = await this.db
      .insert(setlists)
      .values({
        ...fields,
        createdBy: userId,
        ...(bandId ? { bandId } : { ownerUserId: userId }),
      })
      .returning();
    return this.get(setlist.id, userId);
  }

  /** The setlist, my role, its items (with songs and effective values) and set lengths. */
  async get(setlistId: string, userId: string) {
    const { setlist, role } = await this.access.require(
      setlistId,
      userId,
      'viewer',
    );
    const items = await this.itemsOf(setlistId);
    const [band] = setlist.bandId
      ? await this.db
          .select({ id: bands.id, name: bands.name })
          .from(bands)
          .where(eq(bands.id, setlist.bandId))
      : [];
    return {
      ...setlist,
      status: effectiveStatus(setlist),
      // Only owners manage (and see) the public link.
      publicToken: role === 'owner' ? setlist.publicToken : null,
      band: band ?? null,
      myRole: role,
      items,
      summary: summarize(items),
    };
  }

  /* ---------------- public link ---------------- */

  /**
   * Owner. Turns on the read-only public link, or replaces its secret (the
   * old link stops working). 144 random bits: the link can't be guessed.
   */
  async setPublicLink(setlistId: string, userId: string) {
    await this.access.require(setlistId, userId, 'owner');
    const publicToken = randomBytes(18).toString('base64url');
    await this.db
      .update(setlists)
      .set({ publicToken })
      .where(eq(setlists.id, setlistId));
    // Live views on the old link end now.
    this.live.itemsChanged(setlistId);
    return { publicToken };
  }

  /** Owner. Turns the public link off. */
  async removePublicLink(setlistId: string, userId: string) {
    await this.access.require(setlistId, userId, 'owner');
    await this.db
      .update(setlists)
      .set({ publicToken: null })
      .where(eq(setlists.id, setlistId));
    this.live.itemsChanged(setlistId);
  }

  /**
   * What anyone with the public link sees, signed in or not: the running
   * order with keys, tempos, cues and charts. Never ids, people, the setlist's
   * own notes or anything about its libraries. 404 for an unknown or old link.
   */
  async getPublic(token: string) {
    const [setlist] = await this.db
      .select()
      .from(setlists)
      .where(eq(setlists.publicToken, token));
    if (!setlist) throw new NotFoundException('This link doesn’t work anymore');
    const items = await this.itemsOf(setlist.id);
    const [band] = setlist.bandId
      ? await this.db
          .select({ name: bands.name })
          .from(bands)
          .where(eq(bands.id, setlist.bandId))
      : [];
    return {
      name: setlist.name,
      eventDate: setlist.eventDate,
      venue: setlist.venue,
      status: effectiveStatus(setlist),
      band: band ? { name: band.name } : null,
      items: items.map((i) => ({
        type: i.type,
        title: i.effective.title,
        artist: i.song?.artist ?? null,
        writers: i.song?.writers.map((w) => w.name) ?? [],
        key: i.effective.key,
        bpm: i.effective.bpm,
        durationSec: i.effective.durationSec,
        capo: i.effective.capo,
        tuning: i.effective.tuning,
        timeSignature: i.song?.timeSignature ?? null,
        leadVocal: i.leadVocal,
        notes: i.notes,
        transition: i.transition,
        liveStatus: i.liveStatus,
        chart: i.song?.chart ?? null,
        /** The key the chart is written in, for transposing it to `key`. */
        chartKey: i.song?.key ?? null,
      })),
      summary: summarize(items),
    };
  }

  async update(setlistId: string, userId: string, dto: UpdateSetlistDto) {
    await this.access.require(setlistId, userId, 'editor');
    if (Object.keys(dto).length) {
      await this.db.update(setlists).set(dto).where(eq(setlists.id, setlistId));
    }
    return this.get(setlistId, userId);
  }

  async remove(setlistId: string, userId: string) {
    await this.access.require(setlistId, userId, 'owner');
    await this.db.delete(setlists).where(eq(setlists.id, setlistId));
  }

  /**
   * A copy with the same owner, as a fresh draft: items and overrides are
   * copied, live progress and shares are not.
   */
  async duplicate(setlistId: string, userId: string, dto: DuplicateSetlistDto) {
    const { setlist } = await this.access.require(setlistId, userId, 'owner');
    const copyId = await this.db.transaction(async (tx) => {
      const [copy] = await tx
        .insert(setlists)
        .values({
          bandId: setlist.bandId,
          ownerUserId: setlist.ownerUserId,
          name: dto.name ?? `${setlist.name} (copy)`.slice(0, 200),
          eventDate: dto.eventDate,
          venue: setlist.venue,
          targetDurationSec: setlist.targetDurationSec,
          notes: setlist.notes,
          status: 'draft',
          createdBy: userId,
        })
        .returning({ id: setlists.id });
      const items = await tx
        .select()
        .from(setlistItems)
        .where(eq(setlistItems.setlistId, setlistId))
        .orderBy(asc(setlistItems.position));
      if (items.length) {
        await tx.insert(setlistItems).values(
          items.map(
            ({
              id: _id,
              createdAt: _c,
              updatedAt: _u,
              playedAt: _p,
              liveStatus: _l,
              ...item
            }) => ({
              ...item,
              setlistId: copy.id,
            }),
          ),
        );
      }
      return copy.id;
    });
    return this.get(copyId, userId);
  }

  /* ---------------- items ---------------- */

  private async itemsOf(setlistId: string): Promise<ItemView[]> {
    const rows = await this.db
      .select({ item: setlistItems, song: songColumns })
      .from(setlistItems)
      .leftJoin(songs, eq(songs.id, setlistItems.songId))
      .where(eq(setlistItems.setlistId, setlistId))
      .orderBy(asc(setlistItems.position));
    const songIds = [
      ...new Set(rows.flatMap(({ song }) => (song?.id ? [song.id] : []))),
    ];
    const credits = await this.writers.creditsFor(songIds);
    return rows.map(({ item, song }) =>
      withEffective(
        item,
        song?.id ? { ...song, writers: credits.get(song.id) ?? [] } : null,
      ),
    );
  }

  /** The library this setlist's songs come from: its band's, or its owner's personal one. */
  private libraryOf(setlist: Setlist) {
    return setlist.bandId
      ? eq(songs.bandId, setlist.bandId)
      : eq(songs.ownerUserId, setlist.ownerUserId!);
  }

  /**
   * Song picker for editors: active songs of the setlist's library matching
   * `q` (title or artist), at most 25. Lets a guest editor add the owner's
   * songs without browsing the whole library.
   */
  async searchLibrary(
    setlistId: string,
    userId: string,
    q: string | undefined,
  ) {
    const { setlist } = await this.access.require(setlistId, userId, 'editor');
    const filters = [this.libraryOf(setlist), isNull(songs.archivedAt)];
    if (q) {
      const pattern = containsPattern(q);
      filters.push(
        or(
          ilike(songs.title, pattern),
          ilike(songs.artist, pattern),
          // Writers are shown under each title, so they're searched too.
          exists(
            this.db
              .select({ one: sql`1` })
              .from(songWriters)
              .innerJoin(writers, eq(writers.id, songWriters.writerId))
              .where(
                and(
                  eq(songWriters.songId, songs.id),
                  ilike(writers.name, pattern),
                ),
              ),
          ),
        )!,
      );
    }
    const rows = await this.db
      .select({
        id: songs.id,
        title: songs.title,
        artist: songs.artist,
        key: songs.key,
        bpm: songs.bpm,
        durationSec: songs.durationSec,
      })
      .from(songs)
      .where(and(...filters))
      .orderBy(asc(sql`lower(${songs.title})`))
      .limit(25);
    const credits = await this.writers.creditsFor(rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, writers: credits.get(r.id) ?? [] }));
  }

  /** A song from the setlist owner's library (band or personal), not archived. */
  private async assertSongInLibrary(setlist: Setlist, songId: string) {
    const [song] = await this.db
      .select({ id: songs.id, archivedAt: songs.archivedAt })
      .from(songs)
      .where(and(eq(songs.id, songId), this.libraryOf(setlist)));
    if (!song)
      throw new BadRequestException(
        "songId: Song isn't in this setlist's library",
      );
    if (song.archivedAt)
      throw new BadRequestException(
        'songId: Song is archived; restore it first',
      );
  }

  /**
   * 403 unless the user may add songs to the setlist's library (a member of
   * its band, or the personal owner). Guest editors use the library, but
   * don't get to grow it.
   */
  private async requireLibraryAccess(setlist: Setlist, userId: string) {
    const allowed = setlist.bandId
      ? !!(await this.bands.roleOf(setlist.bandId, userId))
      : setlist.ownerUserId === userId;
    if (!allowed) {
      throw new ForbiddenException(
        "catalogSongId: Only people who use this setlist's song library can add catalog songs to it",
      );
    }
  }

  /**
   * Adds an item. A `catalogSongId` puts the library's copy of that catalog
   * song in the setlist, copying it into the library first if needed.
   */
  async addItem(setlistId: string, userId: string, dto: CreateItemDto) {
    const { setlist } = await this.access.require(setlistId, userId, 'editor');
    if (dto.songId) await this.assertSongInLibrary(setlist, dto.songId);
    if (dto.catalogSongId) await this.requireLibraryAccess(setlist, userId);
    const { position: wanted, catalogSongId, ...fields } = dto;

    await this.db.transaction(async (tx) => {
      if (catalogSongId) {
        const song = await this.catalog.librarySongFor(
          catalogSongId,
          setlist.bandId
            ? { bandId: setlist.bandId }
            : { ownerUserId: setlist.ownerUserId! },
          userId,
          tx,
        );
        fields.songId = song.id;
      }
      // Serialize writers to this setlist's order.
      await tx.execute(
        sql`select id from ${setlists} where id = ${setlistId} for update`,
      );
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(setlistItems)
        .where(eq(setlistItems.setlistId, setlistId));
      const position = Math.min(wanted ?? count, count);
      if (position < count) {
        await tx
          .update(setlistItems)
          .set({ position: sql`${setlistItems.position} + 1` })
          .where(
            and(
              eq(setlistItems.setlistId, setlistId),
              gte(setlistItems.position, position),
            ),
          );
      }
      await tx.insert(setlistItems).values({ ...fields, setlistId, position });
      await tx
        .update(setlists)
        .set({ updatedAt: new Date() })
        .where(eq(setlists.id, setlistId));
    });
    return this.get(setlistId, userId);
  }

  private async requireItem(setlistId: string, itemId: string) {
    const [item] = await this.db
      .select()
      .from(setlistItems)
      .where(
        and(eq(setlistItems.id, itemId), eq(setlistItems.setlistId, setlistId)),
      );
    if (!item) throw new NotFoundException('Item not found');
    return item;
  }

  async updateItem(
    setlistId: string,
    itemId: string,
    userId: string,
    dto: UpdateItemDto,
  ) {
    await this.access.require(setlistId, userId, 'editor');
    const item = await this.requireItem(setlistId, itemId);

    if (item.type !== 'song') {
      for (const field of SONG_ONLY_FIELDS) {
        if (dto[field] != null)
          throw new BadRequestException(
            `${field}: Only song items have ${field}`,
          );
      }
      if (dto.durationSec != null && !TIMED_TYPES.includes(item.type)) {
        throw new BadRequestException(
          'durationSec: Only songs and breaks have a duration',
        );
      }
    } else if (dto.title === null && !item.songId) {
      throw new BadRequestException('title: A one-off song needs a title');
    }

    const { liveStatus, ...fields } = dto;
    const live =
      liveStatus === undefined
        ? {}
        : {
            liveStatus,
            playedAt:
              liveStatus === 'played' ? (item.playedAt ?? new Date()) : null,
          };
    await this.db
      .update(setlistItems)
      .set({ ...fields, ...live })
      .where(eq(setlistItems.id, itemId));
    // Open live views show a new key (or a song marked played) straight away.
    this.live.itemsChanged(setlistId);
    return this.get(setlistId, userId);
  }

  async removeItem(setlistId: string, itemId: string, userId: string) {
    await this.access.require(setlistId, userId, 'editor');
    const item = await this.requireItem(setlistId, itemId);
    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from ${setlists} where id = ${setlistId} for update`,
      );
      await tx.delete(setlistItems).where(eq(setlistItems.id, itemId));
      await tx
        .update(setlistItems)
        .set({ position: sql`${setlistItems.position} - 1` })
        .where(
          and(
            eq(setlistItems.setlistId, setlistId),
            gte(setlistItems.position, item.position),
          ),
        );
    });
    return this.get(setlistId, userId);
  }

  /** Rewrites positions from the full ordered id list (every item, each once). */
  async reorder(setlistId: string, userId: string, dto: ReorderItemsDto) {
    await this.access.require(setlistId, userId, 'editor');
    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from ${setlists} where id = ${setlistId} for update`,
      );
      const current = await tx
        .select({ id: setlistItems.id })
        .from(setlistItems)
        .where(eq(setlistItems.setlistId, setlistId));
      const ids = new Set(current.map((r) => r.id));
      const given = new Set(dto.itemIds);
      if (
        given.size !== dto.itemIds.length ||
        given.size !== ids.size ||
        ![...given].every((id) => ids.has(id))
      ) {
        throw new BadRequestException(
          'itemIds: Send every item of this setlist exactly once (it may have changed; reload it)',
        );
      }
      for (const [position, id] of dto.itemIds.entries()) {
        await tx
          .update(setlistItems)
          .set({ position })
          .where(eq(setlistItems.id, id));
      }
      await tx
        .update(setlists)
        .set({ updatedAt: new Date() })
        .where(eq(setlists.id, setlistId));
    });
    return this.get(setlistId, userId);
  }

  /** Back to the plan: every item `planned`, for running the show again. */
  async resetLive(setlistId: string, userId: string) {
    await this.access.require(setlistId, userId, 'editor');
    await this.db
      .update(setlistItems)
      .set({ liveStatus: 'planned', playedAt: null })
      .where(eq(setlistItems.setlistId, setlistId));
    return this.get(setlistId, userId);
  }

  /* ---------------- shares ---------------- */

  /**
   * Who the setlist is shared with. Anyone with access may see it; other
   * people's emails are masked.
   */
  async listShares(setlistId: string, userId: string) {
    await this.access.require(setlistId, userId, 'viewer');
    const shares = await this.db
      .select({
        id: setlistShares.id,
        role: setlistShares.role,
        addedAt: setlistShares.addedAt,
        user: sql<{
          id: string;
          displayName: string;
          email: string;
        } | null>`case when ${users.id} is null then null else json_build_object('id', ${users.id}, 'displayName', ${users.displayName}, 'email', ${users.email}) end`,
        band: sql<{
          id: string;
          name: string;
        } | null>`case when ${bands.id} is null then null else json_build_object('id', ${bands.id}, 'name', ${bands.name}) end`,
      })
      .from(setlistShares)
      .leftJoin(users, eq(users.id, setlistShares.userId))
      .leftJoin(bands, eq(bands.id, setlistShares.bandId))
      .where(eq(setlistShares.setlistId, setlistId))
      .orderBy(asc(setlistShares.addedAt));
    return shares.map((s) =>
      s.user && s.user.id !== userId
        ? { ...s, user: { ...s.user, email: maskEmail(s.user.email) } }
        : s,
    );
  }

  /**
   * People to share with, by name or whole email. Owner only. Its owner, its
   * band's members and its guests are in the access list already.
   */
  async shareCandidates(setlistId: string, userId: string, q: string) {
    const { setlist } = await this.access.require(setlistId, userId, 'owner');
    const guests = this.db
      .select({ id: setlistShares.userId })
      .from(setlistShares)
      .where(
        and(
          eq(setlistShares.setlistId, setlistId),
          // Shares with bands; a NULL would make every "not in" unknown.
          isNotNull(setlistShares.userId),
        ),
      );
    const owners = setlist.bandId
      ? inArray(
          users.id,
          this.db
            .select({ id: bandMembers.userId })
            .from(bandMembers)
            .where(eq(bandMembers.bandId, setlist.bandId)),
        )
      : eq(users.id, setlist.ownerUserId!);
    return this.people.find(userId, q, or(owners, inArray(users.id, guests))!);
  }

  /**
   * Shares with a person (by id or email) or with a band the sharer belongs to.
   * Refuses grantees who already own the setlist: the personal owner, or the
   * band a band setlist belongs to.
   */
  async addShare(setlistId: string, userId: string, dto: CreateShareDto) {
    const { setlist } = await this.access.require(setlistId, userId, 'owner');
    let grantee: { userId: string } | { bandId: string };

    if (!dto.bandId) {
      const user = dto.userId
        ? await this.users.findById(dto.userId)
        : await this.users.findByEmail(dto.email!);
      if (!user) {
        throw new NotFoundException(
          dto.userId
            ? 'That person no longer has an account'
            : 'No Setyflow account uses that email',
        );
      }
      if (user.id === setlist.ownerUserId) {
        throw new BadRequestException('email: That person owns this setlist');
      }
      grantee = { userId: user.id };
    } else {
      const bandId = dto.bandId;
      if (bandId === setlist.bandId) {
        throw new BadRequestException(
          'bandId: This setlist already belongs to that band',
        );
      }
      await this.bands.requireRole(bandId, userId);
      grantee = { bandId };
    }

    try {
      await this.db
        .insert(setlistShares)
        .values({ setlistId, role: dto.role, addedBy: userId, ...grantee });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('Already shared with them');
      throw error;
    }
    return this.listShares(setlistId, userId);
  }

  async updateShare(
    setlistId: string,
    shareId: string,
    userId: string,
    dto: UpdateShareDto,
  ) {
    await this.access.require(setlistId, userId, 'owner');
    const [share] = await this.db
      .update(setlistShares)
      .set({ role: dto.role })
      .where(
        and(
          eq(setlistShares.id, shareId),
          eq(setlistShares.setlistId, setlistId),
        ),
      )
      .returning({ id: setlistShares.id });
    if (!share) throw new NotFoundException('Share not found');
    return this.listShares(setlistId, userId);
  }

  /** The owner removes any share; a guest may remove their own (leave the setlist). */
  async removeShare(setlistId: string, shareId: string, userId: string) {
    const { role } = await this.access.require(setlistId, userId, 'viewer');
    const ownShare = and(
      eq(setlistShares.id, shareId),
      eq(setlistShares.setlistId, setlistId),
    );
    const where =
      role === 'owner'
        ? ownShare
        : and(ownShare, eq(setlistShares.userId, userId));
    const deleted = await this.db
      .delete(setlistShares)
      .where(where)
      .returning({ id: setlistShares.id });
    if (!deleted.length) {
      throw new NotFoundException(
        role === 'owner'
          ? 'Share not found'
          : 'You can only remove your own share',
      );
    }
  }
}
