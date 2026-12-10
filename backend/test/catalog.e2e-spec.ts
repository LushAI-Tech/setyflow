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
import { CatalogImportService } from '../src/catalog/catalog-import.service.js';
import {
  type CatalogCandidate,
  CatalogNormalizer,
  type NormalizedEntry,
  SongSource,
} from '../src/catalog/song-source.js';

type Agent = { email: string; cookie: string };

const MB1 = '11111111-1111-4111-8111-111111111111';
const MB2 = '22222222-2222-4222-8222-222222222222';
const MB3 = '33333333-3333-4333-8333-333333333333';

class FakeSource extends SongSource {
  configured = true;
  candidates: CatalogCandidate[] = [];
  fail: string | null = null;
  async search(): Promise<CatalogCandidate[]> {
    if (this.fail) throw new Error(this.fail);
    return this.candidates;
  }
}

class FakeNormalizer extends CatalogNormalizer {
  configured = true;
  entries: NormalizedEntry[] = [];
  async normalize(): Promise<NormalizedEntry[]> {
    return this.entries;
  }
}

describe('Global song catalog (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let closeDb: () => Promise<void>;
  let n = 0;
  let admin: Agent;
  let alice: Agent;
  let bob: Agent;
  const source = new FakeSource();
  const normalizer = new FakeNormalizer();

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
      .overrideProvider(SongSource)
      .useValue(source)
      .overrideProvider(CatalogNormalizer)
      .useValue(normalizer)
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
    await as(alice).post('/admin/catalog/imports', { query: 'x' }).expect(403);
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

  it('imports drafts for review; drafts stay hidden until published', async () => {
    source.candidates = [
      candidate(MB1, 'Be Thou My Vision (Live)'),
      candidate(MB2, 'Be Thou My Vision'),
      candidate(MB3, 'Holy Holy Holy'),
    ];
    normalizer.entries = [
      {
        musicbrainzId: MB2,
        title: 'Be Thou My Vision',
        originalArtist: null,
        year: 1905,
        writers: [{ name: 'Dallán Forgaill', role: 'words' }],
        note: 'Years disagree between releases',
      },
      {
        musicbrainzId: '99999999-9999-4999-8999-999999999999', // invented: ignored
        title: 'Made Up',
        originalArtist: null,
        year: null,
        writers: [],
        note: null,
      },
      {
        musicbrainzId: MB3,
        title: 'Holy, Holy, Holy',
        originalArtist: 'Choir',
        year: 1861,
        writers: [],
        note: null,
      },
    ];

    const started = await as(admin)
      .post('/admin/catalog/imports', { query: 'hymns', limit: 3 })
      .expect(202);
    await app.get(CatalogImportService).running;
    const job = (
      await as(admin)
        .get(`/admin/catalog/imports/${started.body.id}`)
        .expect(200)
    ).body;
    expect(job).toMatchObject({
      status: 'done',
      found: 3,
      created: 2,
      skipped: 1,
    });

    const drafts = (
      await as(admin).get('/admin/catalog?status=draft').expect(200)
    ).body;
    expect(drafts.map((d: { title: string }) => d.title).sort()).toEqual([
      'Be Thou My Vision',
      'Holy, Holy, Holy',
    ]);
    const vision = drafts.find(
      (d: { title: string }) => d.title === 'Be Thou My Vision',
    );
    expect(vision).toMatchObject({
      source: 'import',
      musicbrainzId: MB2,
      reviewNote: 'Years disagree between releases',
      durationSec: 200,
      referenceUrl: `https://musicbrainz.org/recording/${MB2}`,
    });

    expect((await as(bob).get('/catalog?q=vision')).body).toEqual([]);
    await as(bob).post(`/catalog/${vision.id}/add`, {}).expect(404);

    const published = await as(admin)
      .patch(`/admin/catalog/${vision.id}`, { status: 'published', key: 'D' })
      .expect(200);
    expect(published.body.reviewedAt).not.toBeNull();
    const seen = (await as(bob).get('/catalog?q=vision')).body;
    expect(seen.map((s: { key: string }) => s.key)).toEqual(['D']);

    const summary = (await as(admin).get('/admin/catalog/summary')).body;
    expect(summary.counts).toMatchObject({ draft: 1 });
    expect(summary.importerConfigured).toBe(true);

    // A second import of the same songs creates nothing new.
    await as(admin)
      .post('/admin/catalog/imports', { query: 'hymns', limit: 3 })
      .expect(202);
    await app.get(CatalogImportService).running;
    const [latest] = (await as(admin).get('/admin/catalog/imports')).body;
    expect(latest).toMatchObject({ status: 'done', created: 0 });
  });

  it('records a failed import', async () => {
    source.fail = 'MusicBrainz answered 500';
    await as(admin)
      .post('/admin/catalog/imports', { query: 'broken' })
      .expect(202);
    await app.get(CatalogImportService).running;
    const [latest] = (await as(admin).get('/admin/catalog/imports')).body;
    expect(latest).toMatchObject({
      status: 'failed',
      error: 'MusicBrainz answered 500',
    });
    source.fail = null;
  });

  it('answers 503 when the importer is not configured', async () => {
    normalizer.configured = false;
    await as(admin).post('/admin/catalog/imports', { query: 'x' }).expect(503);
    normalizer.configured = true;
  });
});

function candidate(id: string, title: string): CatalogCandidate {
  return {
    musicbrainzId: id,
    title,
    artist: 'Choir',
    year: 1990,
    durationSec: 200,
    disambiguation: null,
    writers: [],
  };
}
