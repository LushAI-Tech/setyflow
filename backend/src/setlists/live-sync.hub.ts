import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { defer, finalize, type Observable, Subject } from 'rxjs';

/** What every live view of a setlist shows while "Sync to conductor" is on. */
export interface LiveSyncState {
  active: boolean;
  conductor: { id: string; displayName: string } | null;
  /** Whether the conductor has live view open: if not, there's nobody to follow. */
  conductorPresent: boolean;
  /** The item the conductor is on, or null before they move. */
  currentItemId: string | null;
  updatedAt: Date | null;
}

/** The setlist's items changed (a key moved, a song was marked played…): views reload it. */
export interface ItemsChanged {
  itemsChanged: true;
}

export type LiveMessage = LiveSyncState | ItemsChanged;

export const isItemsChanged = (m: LiveMessage): m is ItemsChanged =>
  'itemsChanged' in m;

/**
 * Passes sync changes to the setlist's open live views, within this process.
 * Enough while the app runs as one instance (as its in-memory rate limiter
 * already assumes); with several, publish through Postgres LISTEN/NOTIFY.
 */
@Injectable()
export class LiveSyncHub implements OnModuleDestroy {
  private readonly channels = new Map<string, Subject<LiveMessage>>();
  /** Open live views by setlist and user, kept for `graceMs` after the last one closes. */
  private readonly views = new Map<
    string,
    { open: number; leaving?: NodeJS.Timeout }
  >();
  private readonly departures = new Subject<{
    setlistId: string;
    userId: string;
  }>();
  /** Someone closed their last live view of a setlist, and didn't come back in time. */
  readonly left = this.departures.asObservable();
  /** A dropped connection or a reload within this time doesn't count as leaving. */
  graceMs = 60_000;

  publish(setlistId: string, state: LiveSyncState): void {
    this.channels.get(setlistId)?.next(state);
  }

  /** Tells the setlist's open live views to reload its items. */
  itemsChanged(setlistId: string): void {
    this.channels.get(setlistId)?.next({ itemsChanged: true });
  }

  /** Changes to one setlist's sync and items, from now on. */
  changes(setlistId: string): Observable<LiveMessage> {
    return defer(() => {
      let channel = this.channels.get(setlistId);
      if (!channel) {
        channel = new Subject<LiveMessage>();
        this.channels.set(setlistId, channel);
      }
      const subject = channel;
      return subject.pipe(
        // The last listener gone: forget the channel.
        finalize(() => {
          if (!subject.observed && this.channels.get(setlistId) === subject) {
            this.channels.delete(setlistId);
          }
        }),
      );
    });
  }

  /**
   * Records that `userId` opened a live view. `arrived` is false if they already
   * had one open (or just closed it). Call `leave` when this one closes.
   */
  enter(
    setlistId: string,
    userId: string,
  ): { arrived: boolean; leave: () => void } {
    const key = `${setlistId}:${userId}`;
    let view = this.views.get(key);
    const arrived = !view;
    if (view) {
      clearTimeout(view.leaving);
      view.open++;
    } else {
      view = { open: 1 };
      this.views.set(key, view);
    }
    const entered = view;
    const leave = () => {
      if (--entered.open > 0) return;
      entered.leaving = setTimeout(() => {
        this.views.delete(key);
        this.departures.next({ setlistId, userId });
      }, this.graceMs);
      entered.leaving.unref();
    };
    return { arrived, leave };
  }

  /** Whether `userId` has the setlist's live view open, or only just closed it. */
  isPresent(setlistId: string, userId: string): boolean {
    return this.views.has(`${setlistId}:${userId}`);
  }

  onModuleDestroy() {
    for (const view of this.views.values()) clearTimeout(view.leaving);
    this.departures.complete();
  }

  /** Setlists with someone listening (for tests). */
  get openChannels(): number {
    return this.channels.size;
  }
}
