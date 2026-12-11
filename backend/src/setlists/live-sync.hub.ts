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

/**
 * Passes sync changes to the setlist's open live views, within this process.
 * Enough while the app runs as one instance (as its in-memory rate limiter
 * already assumes); with several, publish through Postgres LISTEN/NOTIFY.
 */
@Injectable()
export class LiveSyncHub {
  private readonly channels = new Map<string, Subject<LiveSyncState>>();

  publish(setlistId: string, state: LiveSyncState): void {
    this.channels.get(setlistId)?.next(state);
  }

  /** Changes to one setlist's sync, from now on. */
  changes(setlistId: string): Observable<LiveSyncState> {
    return defer(() => {
      let channel = this.channels.get(setlistId);
      if (!channel) {
        channel = new Subject<LiveSyncState>();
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
