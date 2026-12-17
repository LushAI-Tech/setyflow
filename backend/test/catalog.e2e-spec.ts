import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { createTestDb } from './support/test-db.js';

import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import type { Database } from '../src/db/types.js';

type Agent = { email: string; cookie: string };

describe('Global song catalog (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let closeDb: () => Promise<void>;
  let n = 0;
  let admin: Agent;
  let alice: Agent;
  let bob: Agent;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.db;
    closeDb = testDb.close;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    [admin, alice, bob] = await Promise.all([
      signUp('Admin'),
      signUp('Alice'),
      signUp('Bob'),
    ]);
    await db
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.email, admin.email));
  });

  afterAll(async () => {
    await app.close();
    await closeDb();
  });

  async function signUp(name: string): Promise<Agent> {
    const email = `${name.toLowerCase()}${++n}@test.local`;
    const res = await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password: 'correct horse battery', displayName: name })
      .expect(201);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.includes('sid='))!;
    return { email, cookie: cookie.split(';')[0] };
  }

  const as = (who: Agent) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', who.cookie),
    post: (url: string, body: object) =>
      request(app.getHttpServer())
        .post(url)
        .set('Cookie', who.cookie)
        .send(body),
    patch: (url: string, body: object) =>
      request(app.getHttpServer())
        .patch(url)
        .set('Cookie', who.cookie)
        .send(body),
    delete: (url: string) =>
      request(app.getHttpServer()).delete(url).set('Cookie', who.cookie),
  });

  const grace = {
    title: 'Amazing Grace',
    year: 1779,
    key: 'G',
    bpm: 72,
    timeSignature: '3/4',
    publicDomain: true,
    chart: '[G]Amazing [C]grace',
    writers: [
      { name: 'John Newton', role: 'words' },
      { name: 'Traditional', role: 'music' },
    ],
  };

  it('needs a session, and admin routes need an admin', async () => {
    await request(app.getHttpServer()).get('/catalog').expect(401);
    await as(alice).get('/admin/catalog').expect(403);
    await as(alice).post('/admin/catalog', { title: 'Nope' }).expect(403);
    await as(alice)
      .post('/admin/catalog/imports', { collection: 'open-hymnal' })
      .expect(403);
    await as(alice).get('/admin/catalog/imports').expect(403);
    const me = await as(admin).get('/auth/me').expect(200);
    expect(me.body.isAdmin).toBe(true);
    expect((await as(alice).get('/auth/me')).body.isAdmin).toBe(false);
  });

  it('admin songs publish at once; everyone can search them', async () => {
    const created = await as(admin).post('/admin/catalog', grace).expect(201);
    expect(created.body).toMatchObject({
      status: 'published',
      source: 'admin',
    });
    expect(created.body.writers.map((w: { name: string }) => w.name)).toEqual([
      'John Newton',
      'Traditional',
    ]);

    for (const q of ['amazing', 'newton', 'GRACE']) {
      const found = await as(bob).get(`/catalog?q=${q}`).expect(200);
      expect(found.body.map((s: { title: string }) => s.title)).toContain(
        'Amazing Grace',
      );
    }
    const [hit] = (await as(bob).get('/catalog?q=amazing')).body;
    expect(hit.status).toBeUndefined();
    expect(hit.createdBy).toBeUndefined();
    expect(hit.chart).toBe('[G]Amazing [C]grace');
  });

  it('gives admins one entry, drafts included, and its chart can be edited', async () => {
    const created = (
      await as(admin)
        .post('/admin/catalog', {
          title: 'Chart Hymn',
          publicDomain: true,
          chart: '[G]One',
        })
        .expect(201)
    ).body as { id: string };
    const one = await as(admin).get(`/admin/catalog/${created.id}`).expect(200);
    expect(one.body).toMatchObject({
      title: 'Chart Hymn',
      status: 'published',
      chart: '[G]One',
    });
    await as(alice).get(`/admin/catalog/${created.id}`).expect(403);
    await as(admin)
      .get('/admin/catalog/00000000-0000-4000-8000-000000000000')
      .expect(404);
    // The fixed paths still answer as before.
    await as(admin).get('/admin/catalog/summary').expect(200);

    const edited = await as(admin)
      .patch(`/admin/catalog/${created.id}`, {
        chart: '{start_of_chorus}\n[C]Two\n{end_of_chorus}\n',
      })
      .expect(200);
    expect(edited.body.chart).toContain('[C]Two');
  });

  it('refuses a chart on a song that is not public domain', async () => {
    const res = await as(admin)
      .post('/admin/catalog', { title: 'Modern Song', chart: '[C]words' })
      .expect(400);
    expect(JSON.stringify(res.body.message)).toContain('public-domain');
  });

  it('blocks a duplicate unless the admin overrides it', async () => {
    // Same title by another artist is a different entry.
    await as(admin)
      .post('/admin/catalog', {
        title: 'amazing grace',
        originalArtist: 'Chris Tomlin',
      })
      .expect(201);
    const dup = await as(admin)
      .post('/admin/catalog', { title: 'AMAZING GRACE' })
      .expect(409);
    expect(dup.body.message).toContain('Already in the catalog');
    await as(admin)
      .post('/admin/catalog', { title: 'AMAZING GRACE', allowDuplicate: true })
      .expect(201);
  });

  it('adds a catalog song to a personal or band library as a private copy', async () => {
    const [entry] = (await as(alice).get('/catalog?q=Amazing Grace')).body;
    const mine = await as(alice)
      .post(`/catalog/${entry.id}/add`, {})
      .expect(201);
    expect(mine.body).toMatchObject({
      title: 'Amazing Grace',
      key: 'G',
      bpm: 72,
      chart: '[G]Amazing [C]grace',
      catalogSongId: entry.id,
      bandId: null,
    });
    expect(mine.body.writers).toEqual(entry.writers);

    const band = (await as(alice).post('/bands', { name: 'Choir' }).expect(201))
      .body;
    const banded = await as(alice)
      .post(`/catalog/${entry.id}/add`, { bandId: band.id })
      .expect(201);
    expect(banded.body.bandId).toBe(band.id);

    await as(bob)
      .post(`/catalog/${entry.id}/add`, { bandId: band.id })
      .expect(404);

    // Adding it again to a library that has it is refused.
    const again409 = await as(alice)
      .post(`/catalog/${entry.id}/add`, {})
      .expect(409);
    expect(again409.body.message).toContain('already in that library');
    await as(alice)
      .post(`/catalog/${entry.id}/add`, { bandId: band.id })
      .expect(409);

    // Editing the copy leaves the catalog alone.
    await as(alice).patch(`/songs/${mine.body.id}`, { key: 'A' }).expect(200);
    const again = (await as(bob).get('/catalog?q=Amazing Grace')).body[0];
    expect(again.key).toBe('G');

    // Deleting the catalog entry keeps the library song.
    await as(admin).delete(`/admin/catalog/${entry.id}`).expect(204);
    const kept = await as(alice).get(`/songs/${mine.body.id}`).expect(200);
    expect(kept.body.catalogSongId).toBeNull();
    expect(kept.body.writers).toHaveLength(2);
  });

  it('keeps a theme on catalog songs and copies it into libraries', async () => {
    const entry = (
      await as(admin)
        .post('/admin/catalog', { title: 'Themed Hymn', theme: 'christian' })
        .expect(201)
    ).body;
    expect(entry.theme).toBe('christian');
    await as(admin)
      .post('/admin/catalog', { title: 'Bad Theme', theme: 'jazz' })
      .expect(400);

    const [found] = (await as(bob).get('/catalog?q=Themed Hymn')).body;
    expect(found.theme).toBe('christian');

    // Filtering by theme, with or without a search.
    await as(admin)
      .post('/admin/catalog', { title: 'Themed Folk Tune', theme: 'folk' })
      .expect(201);
    const titles = async (url: string) =>
      (await as(bob).get(url).expect(200)).body.map(
        (s: { title: string }) => s.title,
      );
    expect(await titles('/catalog?q=Themed')).toEqual(
      expect.arrayContaining(['Themed Hymn', 'Themed Folk Tune']),
    );
    expect(await titles('/catalog?q=Themed&theme=folk')).toEqual([
      'Themed Folk Tune',
    ]);
    const christian = (
      await as(bob).get('/catalog?theme=christian').expect(200)
    ).body;
    expect(christian.length).toBeGreaterThan(0);
    expect(
      christian.every((s: { theme: string }) => s.theme === 'christian'),
    ).toBe(true);
    await as(bob).get('/catalog?theme=jazz').expect(400);

    const added = await as(bob)
      .post(`/catalog/${entry.id}/add`, {})
      .expect(201);
    expect(added.body.theme).toBe('christian');

    const changed = await as(admin)
      .patch(`/admin/catalog/${entry.id}`, { theme: 'folk' })
      .expect(200);
    expect(changed.body.theme).toBe('folk');
    // The library copy is its own: it keeps the theme it was added with.
    const kept = await as(bob).get(`/songs/${added.body.id}`).expect(200);
    expect(kept.body.theme).toBe('christian');
  });

  it('syncs a library copy back to the catalog, keeping library-only fields', async () => {
    const entry = (
      await as(admin)
        .post('/admin/catalog', {
          title: 'Sync Hymn',
          key: 'D',
          bpm: 80,
          publicDomain: true,
          chart: '[D]Original',
          writers: [{ name: 'Sync Writer', role: 'words' }],
        })
        .expect(201)
    ).body as { id: string };
    const song = (
      await as(alice).post(`/catalog/${entry.id}/add`, {}).expect(201)
    ).body as { id: string };
    await as(alice)
      .patch(`/songs/${song.id}`, {
        title: 'My Hymn',
        key: 'E',
        bpm: 99,
        chart: '[E]Mine',
        capo: 2,
        notes: 'slow intro',
        writers: [],
      })
      .expect(200);

    // Others can't sync someone else's song.
    await as(bob).post(`/songs/${song.id}/sync-catalog`, {}).expect(404);

    const synced = await as(alice)
      .post(`/songs/${song.id}/sync-catalog`, {})
      .expect(200);
    expect(synced.body).toMatchObject({
      title: 'Sync Hymn',
      key: 'D',
      bpm: 80,
      chart: '[D]Original',
      capo: 2,
      notes: 'slow intro',
    });
    expect(synced.body.writers.map((w: { name: string }) => w.name)).toEqual([
      'Sync Writer',
    ]);

    // A song typed in by hand has nothing to sync with.
    const typed = (
      await as(alice).post('/songs', { title: 'Hand Typed' }).expect(201)
    ).body as { id: string };
    await as(alice).post(`/songs/${typed.id}/sync-catalog`, {}).expect(400);

    // Unpublished entries can't be synced from.
    await as(admin)
      .patch(`/admin/catalog/${entry.id}`, { status: 'draft' })
      .expect(200);
    await as(alice).post(`/songs/${song.id}/sync-catalog`, {}).expect(404);
    // Deleting the entry clears the link, so there's nothing to sync with.
    await as(admin).delete(`/admin/catalog/${entry.id}`).expect(204);
    await as(alice).post(`/songs/${song.id}/sync-catalog`, {}).expect(400);
  });

  it('treats a copied or typed-in song as already in the library', async () => {
    const entry = (
      await as(admin)
        .post('/admin/catalog', {
          title: 'Duplicate Check Song',
          originalArtist: 'The Testers',
        })
        .expect(201)
    ).body;
    const carol = await signUp('Carol');
    const band = (
      await as(carol).post('/bands', { name: 'Dup Band' }).expect(201)
    ).body;

    // Typed in by hand, different case and spacing: same song.
    await as(carol)
      .post('/songs', {
        title: '  duplicate check SONG ',
        artist: 'the testers',
      })
      .expect(201);
    await as(carol).post(`/catalog/${entry.id}/add`, {}).expect(409);

    // Same title by another artist is a different song.
    const other = (
      await as(admin)
        .post('/admin/catalog', {
          title: 'Duplicate Check Song',
          originalArtist: 'Someone Else',
        })
        .expect(201)
    ).body;
    await as(carol).post(`/catalog/${other.id}/add`, {}).expect(201);

    // A copy into the band keeps the catalog link, so it counts there too.
    const mine = (
      await as(carol).get('/songs?q=Duplicate').expect(200)
    ).body.find((s: { artist: string }) => s.artist === 'Someone Else');
    const copy = (
      await as(carol)
        .post(`/songs/${mine.id}/copy`, { bandId: band.id })
        .expect(201)
    ).body;
    expect(copy.catalogSongId).toBe(other.id);
    await as(carol)
      .post(`/catalog/${other.id}/add`, { bandId: band.id })
      .expect(409);
  });

  it('adds a catalog song straight to a setlist, reusing the library copy', async () => {
    const entry = (
      await as(admin)
        .post('/admin/catalog', {
          title: 'Setlist Test Hymn',
          key: 'D',
          bpm: 80,
          durationSec: 200,
          publicDomain: true,
          chart: '[D]Setlist test hymn',
          writers: [{ name: 'Traditional', role: 'music' }],
        })
        .expect(201)
    ).body;
    const setlist = (
      await as(alice)
        .post('/setlists', { name: 'Sunday', eventDate: '2099-01-01' })
        .expect(201)
    ).body;
    const items = `/setlists/${setlist.id}/items`;

    const first = await as(alice)
      .post(items, { type: 'song', catalogSongId: entry.id, key: 'E' })
      .expect(201);
    const [item] = first.body.items;
    expect(item.song).toMatchObject({
      title: 'Setlist Test Hymn',
      key: 'D',
      chart: '[D]Setlist test hymn',
    });
    // Items carry their song's writers (the live view shows them).
    expect(item.song.writers).toEqual([
      expect.objectContaining({ name: 'Traditional', role: 'music' }),
    ]);
    expect(item.effective).toMatchObject({ key: 'E', durationSec: 200 });
    const library = (await as(alice).get('/songs').expect(200)).body.filter(
      (s: { catalogSongId: string }) => s.catalogSongId === entry.id,
    );
    expect(library).toHaveLength(1);
    expect(library[0].id).toBe(item.songId);
    expect(library[0].writers).toHaveLength(1);

    // A second add uses the same library song, no duplicate.
    const second = await as(alice)
      .post(items, { type: 'song', catalogSongId: entry.id })
      .expect(201);
    expect(second.body.items[1].songId).toBe(item.songId);

    // A band setlist copies into the band's library.
    const band = (await as(alice).post('/bands', { name: 'Hymns' }).expect(201))
      .body;
    const bandSet = (
      await as(alice)
        .post('/setlists', {
          name: 'Band night',
          eventDate: '2099-01-01',
          bandId: band.id,
        })
        .expect(201)
    ).body;
    const banded = await as(alice)
      .post(`/setlists/${bandSet.id}/items`, {
        type: 'song',
        catalogSongId: entry.id,
      })
      .expect(201);
    expect(banded.body.items[0].songId).not.toBe(item.songId);
    const bandSongs = (
      await as(alice).get(`/songs?bandId=${band.id}`).expect(200)
    ).body;
    expect(bandSongs.map((s: { id: string }) => s.id)).toEqual([
      banded.body.items[0].songId,
    ]);

    // A guest editor can't grow the owner's library.
    await as(alice)
      .post(`/setlists/${setlist.id}/shares`, {
        email: bob.email,
        role: 'editor',
      })
      .expect(201);
    await as(bob)
      .post(items, { type: 'song', catalogSongId: entry.id })
      .expect(403);

    // Unknown entries, both ids at once, and non-song items are refused.
    await as(alice)
      .post(items, {
        type: 'song',
        catalogSongId: '99999999-9999-4999-8999-999999999999',
      })
      .expect(404);
    await as(alice)
      .post(items, {
        type: 'song',
        catalogSongId: entry.id,
        songId: item.songId,
      })
      .expect(400);
    await as(alice)
      .post(items, { type: 'note', title: 'x', catalogSongId: entry.id })
      .expect(400);
    expect(
      (await as(alice).get(`/setlists/${setlist.id}`)).body.items,
    ).toHaveLength(2);
  });

  it('lists published songs last added first, or in the order asked for', async () => {
    const ids: Record<string, string> = {};
    for (const [title, originalArtist] of [
      ['Sortable B', 'Zed'],
      ['Sortable C', undefined],
      ['Sortable A', 'abe'],
    ] as const) {
      const res = await as(admin)
        .post('/admin/catalog', { title, originalArtist })
        .expect(201);
      ids[title] = res.body.id;
    }
    const order = async (sort?: string) =>
      (
        await as(admin)
          .get(`/admin/catalog?q=Sortable${sort ? `&sort=${sort}` : ''}`)
          .expect(200)
      ).body.songs
        .map((s: { title: string }) => s.title.at(-1))
        .join('');
    expect(await order()).toBe('ACB');
    expect(await order('oldest')).toBe('BCA');
    expect(await order('title')).toBe('ABC');
    expect(await order('title_desc')).toBe('CBA');
    expect(await order('artist')).toBe('ABC');

    await as(admin)
      .patch(`/admin/catalog/${ids['Sortable B']}`, { bpm: 90 })
      .expect(200);
    expect(await order('updated')).toBe('BAC');
    // An edit doesn't make it newly added; publishing it again does.
    expect(await order()).toBe('ACB');
    for (const status of ['draft', 'published'])
      await as(admin)
        .patch(`/admin/catalog/${ids['Sortable B']}`, { status })
        .expect(200);
    expect(await order()).toBe('BAC');
    await as(admin).get('/admin/catalog?sort=nope').expect(400);
  });

  it('imports public-domain songs as drafts, once, hidden until published', async () => {
    type Song = Record<string, unknown> & { id: string; title: string };
    const page = async (query: string) =>
      (await as(admin).get(`/admin/catalog?${query}`).expect(200)).body as {
        songs: Song[];
        total: number;
      };
    const drafts = async () => {
      const songs: Song[] = [];
      for (;;) {
        const next = await page(
          `status=draft&limit=100&offset=${songs.length}`,
        );
        songs.push(...next.songs);
        if (!next.songs.length || songs.length >= next.total) return songs;
      }
    };
    const status = async (collection: string) =>
      (
        (await as(admin).get('/admin/catalog/imports').expect(200)).body as {
          collection: string;
          total: number;
          imported: number;
        }[]
      ).find((c) => c.collection === collection)!;

    await as(admin)
      .post('/admin/catalog/imports', { collection: 'nope' })
      .expect(400);

    const carols = await status('christmas-songs');
    expect(carols).toMatchObject({ imported: 0 });
    const first = await as(admin)
      .post('/admin/catalog/imports', { collection: 'christmas-songs' })
      .expect(200);
    expect(first.body).toEqual({ created: carols.total, skipped: 0 });

    const hymnal = await status('open-hymnal');
    await as(admin)
      .post('/admin/catalog/imports', { collection: 'open-hymnal' })
      .expect(200);
    // Every draft is on exactly one page, or some could never be reviewed.
    const all = await drafts();
    expect(new Set(all.map((s) => s.id)).size).toBe(
      carols.total + hymnal.total,
    );
    expect(all).toHaveLength(carols.total + hymnal.total);
    const first25 = await page('status=draft');
    expect(first25.songs).toHaveLength(25);
    expect(first25.total).toBe(all.length);
    const matches = await page('status=draft&q=Amazing Grace&limit=1');
    expect(matches.songs).toHaveLength(1);
    expect(matches.total).toBeLessThan(all.length);
    expect((await page('status=draft&offset=5000')).songs).toEqual([]);
    await as(admin).get('/admin/catalog?limit=0').expect(400);

    const carol = all.find(
      (s) => s.title === 'Angels From The Realms Of Glory',
    )!;
    expect(carol).toMatchObject({
      status: 'draft',
      source: 'import',
      publicDomain: true,
      // The key its chords are written in, not the one heard with a capo.
      key: 'G',
      timeSignature: '4/4',
    });
    expect(carol.chart).toContain("[C]Wing your [G]flight o'er");
    expect(all.find((s) => s.title === 'Amazing Grace')).toMatchObject({
      key: 'G',
      year: 1779,
      writers: expect.arrayContaining([
        expect.objectContaining({ name: 'John Newton', role: 'words' }),
      ]),
    });

    const search = '/catalog?q=Angels From The Realms';
    expect((await as(bob).get(search)).body).toEqual([]);
    await as(bob).post(`/catalog/${carol.id}/add`, {}).expect(404);
    await as(admin)
      .patch(`/admin/catalog/${carol.id}`, { status: 'published' })
      .expect(200);
    const [seen] = (await as(bob).get(search)).body;
    expect(seen.chart).toBe(carol.chart);

    // Again: published and rejected songs don't come back.
    const other = all.find((s) => s.title === 'The Holly And The Ivy')!;
    await as(admin)
      .patch(`/admin/catalog/${other.id}`, { status: 'rejected' })
      .expect(200);
    const again = await as(admin)
      .post('/admin/catalog/imports', { collection: 'christmas-songs' })
      .expect(200);
    expect(again.body).toEqual({ created: 0, skipped: carols.total });
    expect(await status('christmas-songs')).toMatchObject({
      imported: carols.total,
    });
  });
});
