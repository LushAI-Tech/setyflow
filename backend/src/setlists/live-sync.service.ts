import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  type MessageEvent,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import {
  concatMap,
  defer,
  endWith,
  filter,
  finalize,
  from,
  ignoreElements,
  interval,
  map,
  merge,
  type Observable,
  share,
  takeUntil,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import {
  bandMembers,
  setlistItems,
  setlistLiveSync,
  setlistMemberOverrides,
  setlistShares,
  setlists,
  users,
} from '../db/schema.js';
import type { Database, Setlist } from '../db/types.js';
import {
  isItemsChanged,
  LiveSyncHub,
  type LiveMessage,
  type LiveSyncState,
} from './live-sync.hub.js';
import { roleFromBand, SetlistAccess } from './setlist-access.service.js';
import type { StartLiveSyncDto } from './setlists.schemas.js';

/** A stream ends after this long; the browser reconnects, through the sign-in check. */
const STREAM_LIFETIME_MS = 15 * 60_000;
/** Keeps proxies from closing a stream that's quiet between songs. */
const HEARTBEAT_MS = 25_000;
/** A position this old is from an earlier show: a conductor coming back doesn't resume it. */
const STALE_POSITION_MS = 6 * 60 * 60_000;
/** Marks a subscriber whose access is gone: the stream ends there. */
const REVOKED = Symbol('revoked');

const OFF: LiveSyncState = {
  active: false,
  conductor: null,
  conductorPresent: false,
  currentItemId: null,
  updatedAt: null,
};

/**
 * "Sync to conductor" in live mode. The setlist's owner turns it on and
 * conducts, or hands conducting to someone who can edit the setlist; the
 * conductor's moves reach every open live view at once.
 */
@Injectable()
export class LiveSyncService implements OnModuleInit {
  private readonly logger = new Logger(LiveSyncService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly access: SetlistAccess,
    private readonly hub: LiveSyncHub,
  ) {}

  onModuleInit() {
    this.hub.left.subscribe(({ setlistId, userId }) => {
      void this.conductorLeft(setlistId, userId);
    });
  }

  /** Viewer. The current sync state. */
  async get(setlistId: string, userId: string): Promise<LiveSyncState> {
    await this.access.require(setlistId, userId, 'viewer');
    return this.state(setlistId);
  }

  /**
   * Owner. Turns sync on, with `conductorUserId` (default: the caller)
   * conducting, or hands conducting over while it's on. The conductor must be
   * able to edit the setlist. Handing over keeps the current item.
   */
  async start(
    setlistId: string,
    userId: string,
    dto: StartLiveSyncDto,
  ): Promise<LiveSyncState> {
    const { setlist } = await this.access.require(setlistId, userId, 'owner');
    const conductorUserId = dto.conductorUserId ?? userId;
    if (conductorUserId !== userId) {
      const role = await this.access.roleOf(setlist, conductorUserId);
      if (role !== 'editor' && role !== 'owner') {
        throw new BadRequestException(
          'conductorUserId: Only someone who can edit this setlist can conduct',
        );
      }
    }
    await this.db
      .insert(setlistLiveSync)
      .values({ setlistId, conductorUserId })
      .onConflictDoUpdate({
        target: setlistLiveSync.setlistId,
        set: { conductorUserId, updatedAt: new Date() },
      });
    return this.publish(setlistId);
  }

  /** Owner. Turns sync off: everyone moves on their own again. */
  async stop(setlistId: string, userId: string): Promise<void> {
    await this.access.require(setlistId, userId, 'owner');
    await this.db
      .delete(setlistLiveSync)
      .where(eq(setlistLiveSync.setlistId, setlistId));
    await this.publish(setlistId);
  }

  /** The conductor only. Moves everyone to `itemId`. */
  async setPosition(
    setlistId: string,
    userId: string,
    itemId: string,
  ): Promise<LiveSyncState> {
    await this.access.require(setlistId, userId, 'viewer');
    const [sync] = await this.db
      .select({ conductorUserId: setlistLiveSync.conductorUserId })
      .from(setlistLiveSync)
      .where(eq(setlistLiveSync.setlistId, setlistId));
    if (!sync || sync.conductorUserId !== userId) {
      throw new ForbiddenException('Only the conductor moves everyone');
    }
    const [item] = await this.db
      .select({ id: setlistItems.id })
      .from(setlistItems)
      .where(
        and(eq(setlistItems.id, itemId), eq(setlistItems.setlistId, setlistId)),
      );
    if (!item) throw new NotFoundException('itemId: Not in this setlist');
    await this.db
      .update(setlistLiveSync)
      .set({ currentItemId: itemId })
      .where(eq(setlistLiveSync.setlistId, setlistId));
    return this.publish(setlistId);
  }

  /**
   * Owner. Who conducting can be handed to: everyone who can edit the
   * setlist (its owner, band members, and editor shares, to people or bands).
   */
  async conductors(setlistId: string, userId: string) {
    const { setlist } = await this.access.require(setlistId, userId, 'owner');
    const ids = await this.editorIds(setlist);
    if (!ids.length) return [];
    return this.db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(inArray(users.id, ids))
      .orderBy(asc(sql`lower(${users.displayName})`));
  }

  /**
   * Viewer. The sync state as Server-Sent Events: the current state at once,
   * then each change. Access is checked when it opens and again before each
   * change is sent, so someone whose access is removed stops receiving; the
   * stream also ends after 15 minutes, and the browser reconnects.
   */
  async events(
    setlistId: string,
    userId: string,
  ): Promise<Observable<MessageEvent>> {
    const { setlist } = await this.access.require(setlistId, userId, 'viewer');
    return defer(() => {
      const { arrived, leave } = this.hub.enter(setlistId, userId);
      if (arrived) void this.conductorArrived(setlistId, userId);
      // Listen before reading the current state, so no change falls in between;
      // the read is dropped if a change already arrived.
      let changed = false;
      const changes = this.hub.changes(setlistId).pipe(
        tap((m) => {
          if (!isItemsChanged(m)) changed = true;
        }),
        concatMap(async (m) =>
          (await this.access.roleOf(setlist, userId)) ? m : REVOKED,
        ),
      );
      const current = from(this.state(setlistId)).pipe(filter(() => !changed));
      // One subscription, shared: it ends when access is revoked.
      const states = merge(changes, current).pipe(
        takeWhile((m): m is LiveMessage => m !== REVOKED),
        map((m): MessageEvent =>
          isItemsChanged(m)
            ? { type: 'items', data: '' }
            : { type: 'sync', data: m },
        ),
        share(),
      );
      const statesDone = states.pipe(ignoreElements(), endWith(true));
      const heartbeat = interval(HEARTBEAT_MS).pipe(
        map((): MessageEvent => ({ type: 'ping', data: '' })),
        takeUntil(statesDone),
      );
      return merge(states, heartbeat).pipe(
        takeUntil(timer(STREAM_LIFETIME_MS)),
        finalize(leave),
      );
    });
  }

  /**
   * The live stream for a public link: whether someone is conducting now (sync
   * is on and the conductor has live view open) and where they are, as a
   * position in the public item list (no ids, no names), and `items` when the
   * setlist changes. Ends once the link is turned off or replaced (link changes
   * are announced on the hub, so that's at once).
   */
  async publicEvents(token: string): Promise<Observable<MessageEvent>> {
    const setlistId = await this.publicSetlistId(token);
    if (!setlistId)
      throw new NotFoundException('This link doesn’t work anymore');
    const stillPublic = async () =>
      (await this.publicSetlistId(token)) === setlistId;
    return defer(() => {
      const changes = this.hub
        .changes(setlistId)
        .pipe(concatMap(async (m) => ((await stillPublic()) ? m : REVOKED)));
      const current = from(this.state(setlistId));
      const events = merge(current, changes).pipe(
        takeWhile((m): m is LiveMessage => m !== REVOKED),
        concatMap(async (m): Promise<MessageEvent> => {
          if (isItemsChanged(m)) return { type: 'items', data: '' };
          return { type: 'sync', data: await this.publicState(setlistId, m) };
        }),
        share(),
      );
      const done = events.pipe(ignoreElements(), endWith(true));
      const heartbeat = interval(HEARTBEAT_MS).pipe(
        map((): MessageEvent => ({ type: 'ping', data: '' })),
        takeUntil(done),
      );
      return merge(events, heartbeat).pipe(
        takeUntil(timer(STREAM_LIFETIME_MS)),
      );
    });
  }

  private async publicSetlistId(token: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: setlists.id })
      .from(setlists)
      .where(eq(setlists.publicToken, token));
    return row?.id ?? null;
  }

  /** Sync as a public link sees it: the conductor's item as its index in the running order. */
  private async publicState(
    setlistId: string,
    state: LiveSyncState,
  ): Promise<{ active: boolean; currentIndex: number | null }> {
    // Sync stays on when the conductor just closes live view: nobody to follow then.
    const conducting = state.active && state.conductorPresent;
    if (!conducting || !state.currentItemId) {
      return { active: conducting, currentIndex: null };
    }
    const order = await this.db
      .select({ id: setlistItems.id })
      .from(setlistItems)
      .where(eq(setlistItems.setlistId, setlistId))
      .orderBy(asc(setlistItems.position));
    const index = order.findIndex((i) => i.id === state.currentItemId);
    return { active: true, currentIndex: index >= 0 ? index : null };
  }

  private async state(setlistId: string): Promise<LiveSyncState> {
    const [row] = await this.db
      .select({
        conductorId: users.id,
        conductorName: users.displayName,
        currentItemId: setlistLiveSync.currentItemId,
        updatedAt: setlistLiveSync.updatedAt,
      })
      .from(setlistLiveSync)
      .innerJoin(users, eq(users.id, setlistLiveSync.conductorUserId))
      .where(eq(setlistLiveSync.setlistId, setlistId));
    if (!row) return OFF;
    return {
      active: true,
      conductor: { id: row.conductorId, displayName: row.conductorName },
      conductorPresent: this.hub.isPresent(setlistId, row.conductorId),
      currentItemId: row.currentItemId,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * If `userId` conducts, tells everyone they're here. A position left from an
   * earlier show (the server restarted before it was cleared) is dropped first.
   */
  private async conductorArrived(setlistId: string, userId: string) {
    try {
      await this.db
        .update(setlistLiveSync)
        .set({ currentItemId: null })
        .where(
          and(
            this.conductedBy(setlistId, userId),
            lt(
              setlistLiveSync.updatedAt,
              new Date(Date.now() - STALE_POSITION_MS),
            ),
          ),
        );
      const state = await this.state(setlistId);
      if (state.conductor?.id === userId) this.hub.publish(setlistId, state);
    } catch (error) {
      this.logger.warn(
        `Could not announce the conductor: ${(error as Error).message}`,
      );
    }
  }

  /**
   * If `userId` conducts, forgets their position, so coming back later doesn't
   * pull everyone to where the last show ended, and tells everyone they left.
   */
  private async conductorLeft(setlistId: string, userId: string) {
    try {
      const left = await this.db
        .update(setlistLiveSync)
        .set({ currentItemId: null })
        .where(this.conductedBy(setlistId, userId))
        .returning({ setlistId: setlistLiveSync.setlistId });
      if (left.length) await this.publish(setlistId);
    } catch (error) {
      this.logger.warn(
        `Could not clear the conductor: ${(error as Error).message}`,
      );
    }
  }

  private conductedBy(setlistId: string, userId: string) {
    return and(
      eq(setlistLiveSync.setlistId, setlistId),
      eq(setlistLiveSync.conductorUserId, userId),
    );
  }

  private async publish(setlistId: string): Promise<LiveSyncState> {
    const state = await this.state(setlistId);
    this.hub.publish(setlistId, state);
    return state;
  }

  /** Users who can edit `setlist`, owners included. */
  private async editorIds(setlist: Setlist): Promise<string[]> {
    const ids = new Set<string>();
    if (setlist.ownerUserId) ids.add(setlist.ownerUserId);
    // Members of the setlist's own band who can edit it: owners and admins,
    // and plain members unless their access (or the setlist's) is less.
    if (setlist.bandId) {
      const members = await this.db
        .select({
          userId: bandMembers.userId,
          role: bandMembers.role,
          override: setlistMemberOverrides.access,
        })
        .from(bandMembers)
        .leftJoin(
          setlistMemberOverrides,
          and(
            eq(setlistMemberOverrides.setlistId, setlist.id),
            eq(setlistMemberOverrides.userId, bandMembers.userId),
          ),
        )
        .where(eq(bandMembers.bandId, setlist.bandId));
      for (const m of members) {
        const role = roleFromBand(m.role, m.override ?? setlist.memberAccess);
        if (role === 'editor' || role === 'owner') ids.add(m.userId);
      }
    }
    const shares = await this.db
      .select({ userId: setlistShares.userId, bandId: setlistShares.bandId })
      .from(setlistShares)
      .where(
        and(
          eq(setlistShares.setlistId, setlist.id),
          eq(setlistShares.role, 'editor'),
        ),
      );
    for (const s of shares) if (s.userId) ids.add(s.userId);
    const sharedBands = shares.flatMap((s) => (s.bandId ? [s.bandId] : []));
    if (sharedBands.length) {
      const members = await this.db
        .select({ userId: bandMembers.userId })
        .from(bandMembers)
        .where(
          or(...sharedBands.map((bandId) => eq(bandMembers.bandId, bandId))),
        );
      for (const m of members) ids.add(m.userId);
    }
    return [...ids];
  }
}
