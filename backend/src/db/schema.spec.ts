import { eq } from 'drizzle-orm';
import { createTestDb } from '../../test/support/test-db.js';
import {
  bandMembers,
  bands,
  setlistItems,
  setlists,
  setlistShares,
  songs,
  users,
} from './schema.js';
import type { Database } from './types.js';

/** Every message in a (Drizzle-wrapped) error's cause chain. */
function messages(error: unknown): string {
  const out: string[] = [];
  for (
    let e = error;
    e && typeof e === 'object';
    e = (e as { cause?: unknown }).cause
  ) {
    out.push(String((e as { message?: unknown }).message));
  }
  return out.join(' | ');
}

/** Asserts the write is refused by the named constraint. */
async function expectViolation(write: Promise<unknown>, constraint: string) {
  let error: unknown;
  try {
    await write;
  } catch (e) {
    error = e;
  }
  expect(error, `expected "${constraint}" to refuse the write`).toBeDefined();
  expect(messages(error)).toContain(constraint);
}

describe('setlist schema constraints', () => {
  let db: Database;
  let close: () => Promise<void>;
  let n = 0;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
  });
  afterAll(() => close());

  const newUser = async () => {
    const [u] = await db
      .insert(users)
      .values({ email: `u${++n}@test.local`, displayName: `User ${n}` })
      .returning();
    return u;
  };
  const newBand = async () => {
    const owner = await newUser();
    const [band] = await db
      .insert(bands)
      .values({ name: `Band ${++n}`, createdBy: owner.id })
      .returning();
    await db
      .insert(bandMembers)
      .values({ bandId: band.id, userId: owner.id, role: 'owner' });
    return band;
  };

  describe('ownership: band XOR person', () => {
    it('accepts a band song and a personal song', async () => {
      const band = await newBand();
      const user = await newUser();
      await db.insert(songs).values({ bandId: band.id, title: 'Band song' });
      const [personal] = await db
        .insert(songs)
        .values({ ownerUserId: user.id, title: 'Mine' })
        .returning();
      expect(personal.tags).toEqual([]);
    });

    it('refuses a song with both owners or neither', async () => {
      const band = await newBand();
      const user = await newUser();
      await expectViolation(
        db
          .insert(songs)
          .values({ bandId: band.id, ownerUserId: user.id, title: 'Both' }),
        'songs_one_owner',
      );
      await expectViolation(
        db.insert(songs).values({ title: 'Nobody' }),
        'songs_one_owner',
      );
    });

    it('refuses a setlist with both owners or neither', async () => {
      const band = await newBand();
      const user = await newUser();
      await expectViolation(
        db
          .insert(setlists)
          .values({ bandId: band.id, ownerUserId: user.id, name: 'Both' }),
        'setlists_one_owner',
      );
      await expectViolation(
        db.insert(setlists).values({ name: 'Nobody' }),
        'setlists_one_owner',
      );
    });
  });

  describe('setlist shares: user XOR band, one per grantee', () => {
    it('shares with a person and with a band, once each', async () => {
      const owner = await newUser();
      const guest = await newUser();
      const band = await newBand();
      const [setlist] = await db
        .insert(setlists)
        .values({ ownerUserId: owner.id, name: 'Friday' })
        .returning();

      await db
        .insert(setlistShares)
        .values({ setlistId: setlist.id, userId: guest.id, role: 'viewer' });
      await db
        .insert(setlistShares)
        .values({ setlistId: setlist.id, bandId: band.id, role: 'editor' });

      await expectViolation(
        db
          .insert(setlistShares)
          .values({ setlistId: setlist.id, userId: guest.id, role: 'editor' }),
        'setlist_shares_setlist_user_unique',
      );
      await expectViolation(
        db
          .insert(setlistShares)
          .values({ setlistId: setlist.id, bandId: band.id, role: 'viewer' }),
        'setlist_shares_setlist_band_unique',
      );
    });

    it('refuses a share with both grantees or neither', async () => {
      const owner = await newUser();
      const guest = await newUser();
      const band = await newBand();
      const [setlist] = await db
        .insert(setlists)
        .values({ ownerUserId: owner.id, name: 'Sat' })
        .returning();
      await expectViolation(
        db.insert(setlistShares).values({
          setlistId: setlist.id,
          userId: guest.id,
          bandId: band.id,
          role: 'viewer',
        }),
        'setlist_shares_one_grantee',
      );
      await expectViolation(
        db
          .insert(setlistShares)
          .values({ setlistId: setlist.id, role: 'viewer' }),
        'setlist_shares_one_grantee',
      );
    });

    it('deleting a setlist removes its shares and items', async () => {
      const owner = await newUser();
      const guest = await newUser();
      const [setlist] = await db
        .insert(setlists)
        .values({ ownerUserId: owner.id, name: 'Gone' })
        .returning();
      await db
        .insert(setlistShares)
        .values({ setlistId: setlist.id, userId: guest.id, role: 'viewer' });
      await db.insert(setlistItems).values({
        setlistId: setlist.id,
        position: 0,
        type: 'note',
        title: 'Hi',
      });

      await db.delete(setlists).where(eq(setlists.id, setlist.id));
      expect(
        await db
          .select()
          .from(setlistShares)
          .where(eq(setlistShares.setlistId, setlist.id)),
      ).toEqual([]);
      expect(
        await db
          .select()
          .from(setlistItems)
          .where(eq(setlistItems.setlistId, setlist.id)),
      ).toEqual([]);
    });
  });

  describe('setlist items', () => {
    let setlistId: string;
    let songId: string;

    beforeAll(async () => {
      const owner = await newUser();
      const [song] = await db
        .insert(songs)
        .values({ ownerUserId: owner.id, title: 'Midnight Drive' })
        .returning();
      const [setlist] = await db
        .insert(setlists)
        .values({ ownerUserId: owner.id, name: 'Items' })
        .returning();
      songId = song.id;
      setlistId = setlist.id;
    });

    it('accepts every item type in its valid form', async () => {
      await db.insert(setlistItems).values([
        { setlistId, position: 0, type: 'set_divider', title: 'Set 1' },
        {
          setlistId,
          position: 1,
          type: 'song',
          songId,
          key: 'C#m',
          bpm: 118,
          capo: 2,
          transition: 'segue',
        },
        {
          setlistId,
          position: 2,
          type: 'song',
          title: 'One-off jam',
          durationSec: 240,
        },
        {
          setlistId,
          position: 3,
          type: 'break',
          title: 'Break',
          durationSec: 900,
        },
        { setlistId, position: 4, type: 'encore' },
        { setlistId, position: 5, type: 'note', title: 'Band intros' },
      ]);
      const rows = await db
        .select()
        .from(setlistItems)
        .where(eq(setlistItems.setlistId, setlistId));
      expect(rows).toHaveLength(6);
      expect(rows.every((r) => r.liveStatus === 'planned')).toBe(true);
    });

    it('a song item needs a library song or a title', async () => {
      await expectViolation(
        db
          .insert(setlistItems)
          .values({ setlistId, position: 9, type: 'song' }),
        'setlist_items_song_has_source',
      );
    });

    it('only song items may reference a song', async () => {
      await expectViolation(
        db
          .insert(setlistItems)
          .values({ setlistId, position: 9, type: 'break', songId }),
        'setlist_items_song_id_only_for_songs',
      );
    });

    it('checks key, BPM, capo, duration and position', async () => {
      const base = {
        setlistId,
        position: 9,
        type: 'song' as const,
        title: 'X',
      };
      await expectViolation(
        db.insert(setlistItems).values({ ...base, key: 'H' }),
        'setlist_items_key_format',
      );
      await expectViolation(
        db.insert(setlistItems).values({ ...base, key: 'cm' }),
        'setlist_items_key_format',
      );
      await expectViolation(
        db.insert(setlistItems).values({ ...base, bpm: 10 }),
        'setlist_items_bpm_range',
      );
      await expectViolation(
        db.insert(setlistItems).values({ ...base, capo: 13 }),
        'setlist_items_capo_range',
      );
      await expectViolation(
        db.insert(setlistItems).values({ ...base, durationSec: -1 }),
        'setlist_items_duration_nonnegative',
      );
      await expectViolation(
        db.insert(setlistItems).values({ ...base, position: -1 }),
        'setlist_items_position_nonnegative',
      );
    });

    it('checks song defaults the same way, plus time signature', async () => {
      const owner = await newUser();
      const base = { ownerUserId: owner.id, title: 'Y' };
      await expectViolation(
        db.insert(songs).values({ ...base, key: 'Bbb' }),
        'songs_key_format',
      );
      await expectViolation(
        db.insert(songs).values({ ...base, bpm: 401 }),
        'songs_bpm_range',
      );
      await expectViolation(
        db.insert(songs).values({ ...base, timeSignature: 'four' }),
        'songs_time_signature_format',
      );
      await db.insert(songs).values({
        ...base,
        key: 'Bb',
        bpm: 400,
        timeSignature: '12/8',
        capo: 0,
      });
    });
  });

  describe('deleting songs, bands and users', () => {
    it('refuses to delete a song used in a setlist; archiving keeps it in the setlist', async () => {
      const owner = await newUser();
      const [song] = await db
        .insert(songs)
        .values({ ownerUserId: owner.id, title: 'Keeper' })
        .returning();
      const [setlist] = await db
        .insert(setlists)
        .values({ ownerUserId: owner.id, name: 'Past show' })
        .returning();
      await db.insert(setlistItems).values({
        setlistId: setlist.id,
        position: 0,
        type: 'song',
        songId: song.id,
      });

      await expectViolation(
        db.delete(songs).where(eq(songs.id, song.id)),
        'setlist_items_song_id_songs_id_fkey',
      );

      await db
        .update(songs)
        .set({ archivedAt: new Date() })
        .where(eq(songs.id, song.id));
      const [row] = await db
        .select({ title: songs.title, archivedAt: songs.archivedAt })
        .from(setlistItems)
        .innerJoin(songs, eq(songs.id, setlistItems.songId))
        .where(eq(setlistItems.setlistId, setlist.id));
      expect(row.title).toBe('Keeper');
      expect(row.archivedAt).toBeInstanceOf(Date);
    });

    it('deleting a band removes its members, songs, setlists, items and shares', async () => {
      const band = await newBand();
      const guest = await newUser();
      const [song] = await db
        .insert(songs)
        .values({ bandId: band.id, title: 'Band anthem' })
        .returning();
      const [setlist] = await db
        .insert(setlists)
        .values({ bandId: band.id, name: 'Band show' })
        .returning();
      await db.insert(setlistItems).values({
        setlistId: setlist.id,
        position: 0,
        type: 'song',
        songId: song.id,
      });
      await db
        .insert(setlistShares)
        .values({ setlistId: setlist.id, userId: guest.id, role: 'viewer' });

      await db.delete(bands).where(eq(bands.id, band.id));

      expect(
        await db
          .select()
          .from(bandMembers)
          .where(eq(bandMembers.bandId, band.id)),
      ).toEqual([]);
      expect(
        await db.select().from(songs).where(eq(songs.id, song.id)),
      ).toEqual([]);
      expect(
        await db.select().from(setlists).where(eq(setlists.id, setlist.id)),
      ).toEqual([]);
      expect(
        await db
          .select()
          .from(setlistShares)
          .where(eq(setlistShares.setlistId, setlist.id)),
      ).toEqual([]);
    });

    it('deleting a user removes their personal songs and setlists (even when the setlist uses the song)', async () => {
      const user = await newUser();
      const [song] = await db
        .insert(songs)
        .values({ ownerUserId: user.id, title: 'Solo' })
        .returning();
      const [setlist] = await db
        .insert(setlists)
        .values({ ownerUserId: user.id, name: 'Solo show' })
        .returning();
      await db.insert(setlistItems).values({
        setlistId: setlist.id,
        position: 0,
        type: 'song',
        songId: song.id,
      });

      await db.delete(users).where(eq(users.id, user.id));

      expect(
        await db.select().from(songs).where(eq(songs.id, song.id)),
      ).toEqual([]);
      expect(
        await db.select().from(setlists).where(eq(setlists.id, setlist.id)),
      ).toEqual([]);
    });

    it('a band losing its creator keeps the band (created_by set to null)', async () => {
      const creator = await newUser();
      const [band] = await db
        .insert(bands)
        .values({ name: 'Survivors', createdBy: creator.id })
        .returning();
      await db.delete(users).where(eq(users.id, creator.id));
      const [row] = await db.select().from(bands).where(eq(bands.id, band.id));
      expect(row.createdBy).toBeNull();
    });
  });
});
