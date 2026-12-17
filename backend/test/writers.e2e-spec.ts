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

describe('Writers and song credits (e2e)', () => {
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

  it('needs a session', async () => {
    await request(app.getHttpServer()).get('/writers').expect(401);
  });

  it('adds a writer once, ignoring case and extra spaces', async () => {
    const created = await as(alice)
      .post('/writers', { name: '  John   Newton ' })
      .expect(201);
    expect(created.body.name).toBe('John Newton');
    const again = await as(bob)
      .post('/writers', { name: 'john newton' })
      .expect(200);
    expect(again.body).toEqual(created.body); // shared across users, same entry
    await as(alice).post('/writers', { name: '   ' }).expect(400);
  });

  it('searches the shared list: exact, then prefix, then contains', async () => {
    for (const name of ['Newton Faulkner', 'Isaac Newton', 'Newt']) {
      await as(bob).post('/writers', { name }).expect(201);
    }
    const res = await as(alice).get('/writers?q=newt').expect(200);
    expect(res.body.map((w: { name: string }) => w.name)).toEqual([
      'Newt',
      'Newton Faulkner',
      'Isaac Newton',
      'John Newton',
    ]);
    expect(Object.keys(res.body[0]).sort()).toEqual(['id', 'name', 'verified']); // names only, no songs
  });

  it('credits writers on a song by id or by new name, in order, with roles', async () => {
    const newton = (await as(alice).get('/writers?q=john newton').expect(200))
      .body[0];
    const song = (
      await as(alice)
        .post('/songs', {
          title: 'Amazing Grace',
          writers: [
            { writerId: newton.id, role: 'words' },
            { name: 'Traditional', role: 'music' },
            { name: 'JOHN NEWTON' }, // same writer twice: first credit wins
          ],
        })
        .expect(201)
    ).body;
    expect(song.writers).toEqual([
      {
        id: newton.id,
        name: 'John Newton',
        role: 'words',
        photoUrl: null,
        verified: false,
      },
      {
        id: expect.any(String),
        name: 'Traditional',
        role: 'music',
        photoUrl: null,
        verified: false,
      },
    ]);
    // the new name joined the shared list
    expect(
      (await as(bob).get('/writers?q=tradit').expect(200)).body,
    ).toHaveLength(1);
  });

  it('replaces credits on update and leaves them alone when omitted', async () => {
    const song = (
      await as(alice)
        .post('/songs', { title: 'Credits', writers: [{ name: 'A Writer' }] })
        .expect(201)
    ).body;
    const kept = (
      await as(alice).patch(`/songs/${song.id}`, { bpm: 90 }).expect(200)
    ).body;
    expect(kept.writers.map((w: { name: string }) => w.name)).toEqual([
      'A Writer',
    ]);
    const replaced = (
      await as(alice)
        .patch(`/songs/${song.id}`, {
          writers: [{ name: 'B Writer', role: 'music' }],
        })
        .expect(200)
    ).body;
    expect(replaced.writers).toEqual([
      {
        id: expect.any(String),
        name: 'B Writer',
        role: 'music',
        photoUrl: null,
        verified: false,
      },
    ]);
    expect(
      (await as(alice).patch(`/songs/${song.id}`, { writers: [] }).expect(200))
        .body.writers,
    ).toEqual([]);
    await as(alice)
      .patch(`/songs/${song.id}`, {
        writers: [{ writerId: '00000000-0000-4000-8000-000000000000' }],
      })
      .expect(400);
  });

  it('finds songs by writer name or writer id, only in your own library', async () => {
    const newton = (await as(alice).get('/writers?q=john newton').expect(200))
      .body[0];
    const byName = (await as(alice).get('/songs?q=newton').expect(200)).body;
    expect(byName.map((s: { title: string }) => s.title)).toEqual([
      'Amazing Grace',
    ]);
    const byId = (
      await as(alice).get(`/songs?writerId=${newton.id}`).expect(200)
    ).body;
    expect(byId.map((s: { title: string }) => s.title)).toEqual([
      'Amazing Grace',
    ]);
    // Bob shares the writer list, not Alice's songs.
    expect(
      (await as(bob).get(`/songs?writerId=${newton.id}`).expect(200)).body,
    ).toEqual([]);
  });
});
