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

type Agent = { email: string; cookie: string };

describe('Copying a song to another library (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let n = 0;
  let alice: Agent;
  let bob: Agent;

  beforeAll(async () => {
    const { db, close } = await createTestDb();
    closeDb = close;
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
    [alice, bob] = await Promise.all([signUp('Alice'), signUp('Bob')]);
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
  });

  const full = {
    title: 'Amazing Grace',
    artist: 'Choir',
    key: 'G',
    bpm: 72,
    timeSignature: '3/4',
    durationSec: 240,
    capo: 2,
    tuning: 'Drop D',
    chart: '[G]Amazing [C]grace',
    referenceUrl: 'https://example.com/grace',
    tags: ['hymn', 'slow'],
    notes: 'Slow last verse',
    writers: [
      { name: 'John Newton', role: 'words' },
      { name: 'Traditional', role: 'music' },
    ],
  };
  const fields = Object.keys(full).filter((k) => k !== 'writers');

  async function band(owner: Agent, name: string): Promise<string> {
    return (await as(owner).post('/bands', { name }).expect(201)).body.id;
  }

  it('needs a session', async () => {
    await request(app.getHttpServer())
      .post('/songs/00000000-0000-4000-8000-000000000000/copy')
      .send({})
      .expect(401);
  });

  it('copies a personal song into a band with every field and its credits', async () => {
    const bandId = await band(alice, 'Copy Band');
    const src = (await as(alice).post('/songs', full).expect(201)).body;
    const res = await as(alice)
      .post(`/songs/${src.id}/copy`, { bandId })
      .expect(201);
    expect(res.body.id).not.toBe(src.id);
    expect(res.body.bandId).toBe(bandId);
    expect(res.body.ownerUserId).toBeNull();
    for (const f of fields) expect(res.body[f]).toEqual(src[f]);
    expect(res.body.writers).toEqual(src.writers);

    const bandSongs = await as(alice)
      .get(`/songs?bandId=${bandId}`)
      .expect(200);
    expect(bandSongs.body.map((s: { id: string }) => s.id)).toEqual([
      res.body.id,
    ]);
    const mine = await as(alice).get('/songs').expect(200);
    expect(mine.body.map((s: { id: string }) => s.id)).toContain(src.id);
  });

  it('copies a band song into my personal library; the copy is independent and active', async () => {
    const bandId = await band(alice, 'Archive Band');
    const src = (
      await as(alice)
        .post('/songs', { ...full, bandId })
        .expect(201)
    ).body;
    await as(alice).patch(`/songs/${src.id}`, { archived: true }).expect(200);

    const copy = (
      await as(alice)
        .post(`/songs/${src.id}/copy`, { bandId: null })
        .expect(201)
    ).body;
    expect(copy.ownerUserId).toBeDefined();
    expect(copy.bandId).toBeNull();
    expect(copy.archivedAt).toBeNull();

    await as(alice)
      .patch(`/songs/${copy.id}`, { key: 'A', writers: [{ name: 'Someone' }] })
      .expect(200);
    const original = (await as(alice).get(`/songs/${src.id}`).expect(200)).body;
    expect(original.key).toBe('G');
    expect(original.writers.map((w: { name: string }) => w.name)).toEqual([
      'John Newton',
      'Traditional',
    ]);
  });

  it('refuses the same library, bands I am not in, and songs I cannot see', async () => {
    const own = (await as(alice).post('/songs', { title: 'Mine' }).expect(201))
      .body;
    const res = await as(alice).post(`/songs/${own.id}/copy`, {}).expect(400);
    expect(res.body.message).toContain('already in that library');

    const bobsBand = await band(bob, 'Bob Band');
    await as(alice)
      .post(`/songs/${own.id}/copy`, { bandId: bobsBand })
      .expect(404);
    await as(bob)
      .post(`/songs/${own.id}/copy`, { bandId: bobsBand })
      .expect(404);
    await as(alice)
      .post(`/songs/${own.id}/copy`, { bandId: 'nope' })
      .expect(400);
  });
});
