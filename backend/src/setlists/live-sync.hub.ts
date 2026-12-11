import { Injectable } from '@nestjs/common';
import { defer, finalize, type Observable, Subject } from 'rxjs';

/** What every live view of a setlist shows while "Sync to conductor" is on. */
export interface LiveSyncState {
  active: boolean;
  conductor: { id: string; displayName: string } | null;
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
export class LiveSyncHub {
  private readonly channels = new Map<string, Subject<LiveMessage>>();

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

  /** Setlists with someone listening (for tests). */
  get openChannels(): number {
    return this.channels.size;
  }
}
