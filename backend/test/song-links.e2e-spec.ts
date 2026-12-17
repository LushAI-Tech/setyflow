import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import { PageFetcher } from '../src/song-links/page-fetcher.js';
import { createTestDb } from './support/test-db.js';

type Agent = { email: string; cookie: string };

const URL = 'https://www.mizolyric.com/2020/01/a-test-song.html';
const PAGE = `<h1 class="post-title">A test song</h1>
  <div class="post-body"><b>Phuahtu: Ann Writer<br/>Satu: Sam Singer</b><br/><br/>
  First line<br/>Second line<br/><br/><i>Chorus line</i></div>`;

describe('Adding songs from a link (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let n = 0;
  let fetches = 0;
  let page = PAGE;
  let alice: Agent;
  let bob: Agent;

  beforeAll(async () => {
    const { db, close } = await createTestDb();
    closeDb = close;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PageFetcher)
      .useValue({ get: async () => (fetches++, page) })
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
    await db
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.email, bob.email));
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

  const post = (who: Agent, path: string, body: object) =>
    request(app.getHttpServer())
      .post(path)
      .set('Cookie', who.cookie)
      .send(body);

  it('adds the song with its lyrics, once per library', async () => {
    const added = await post(alice, '/songs/from-link', {
      url: `${URL}?utm=x#top`,
    }).expect(201);
    expect(added.body).toMatchObject({
      title: 'A test song',
      artist: 'Sam Singer',
      referenceUrl: URL,
      writers: [{ name: 'Ann Writer', role: 'words_and_music' }],
    });
    expect(added.body.chart).toContain('First line\nSecond line');
    await post(alice, '/songs/from-link', { url: URL }).expect(409);
  });

  it('never fetches other sites, list pages or for a band you are not in', async () => {
    const before = fetches;
    for (const url of [
      'https://example.com/2020/01/a.html',
      'http://localhost:3000/2020/01/a.html',
      'https://www.mizolyric.com.evil.test/2020/01/a.html',
      'https://www.mizolyric.com/',
      'file:///etc/passwd',
    ])
      await post(alice, '/songs/from-link', { url }).expect(400);
    await post(alice, '/songs/from-link', {
      url: URL,
      bandId: '00000000-0000-4000-8000-000000000000',
    }).expect(404);
    expect(fetches).toBe(before);
  });

  it('capitalizes the first letter of the title', async () => {
    for (const [given, saved] of [
      ['ka hla Thar', 'Ka hla Thar'],
      ['“ṭhian ṭha', '“Ṭhian ṭha'],
      ["'98 boy", "'98 boy"],
    ]) {
      page = PAGE.replace('A test song', given);
      const res = await post(bob, '/songs/from-link', {
        url: URL.replace('a-test-song', `song-${++n}`),
      }).expect(201);
      expect(res.body.title).toBe(saved);
    }
    page = PAGE;
  });

  it('says so when the page has no song', async () => {
    page = '<h1>Nothing here</h1>';
    await post(bob, '/songs/from-link', { url: URL }).expect(422);
    page = PAGE;
  });

  it('admins publish to the catalog; lyrics only for public domain songs', async () => {
    const path = '/admin/catalog/from-link';
    await post(alice, path, { url: URL }).expect(403);
    const plain = await post(bob, path, { url: URL }).expect(201);
    expect(plain.body).toMatchObject({
      status: 'published',
      originalArtist: 'Sam Singer',
      publicDomain: false,
      chart: null,
    });
    await post(bob, path, { url: URL }).expect(409);
    page = PAGE.replace('A test song', 'An old song');
    const old = await post(bob, path, { url: URL, publicDomain: true }).expect(
      201,
    );
    expect(old.body.chart).toContain('First line');
    page = PAGE;
  });

  it('lists the supported sites', async () => {
    const res = await request(app.getHttpServer())
      .get('/song-links/sites')
      .set('Cookie', alice.cookie)
      .expect(200);
    expect(res.body).toEqual(['mizolyric.com', 'mizolyrics.com']);
  });
});
