import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ThrottlerStorage } from '@nestjs/throttler';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { users } from '../src/db/schema.js';
import type { Database } from '../src/db/types.js';
import { createTestDb } from './support/test-db.js';

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('Image uploads (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let database: Database;
  const disk = new InMemoryDisk();
  let n = 0;

  beforeAll(async () => {
    // The default URLs, whatever the developer's .env says.
    vi.stubEnv('MEDIA_PUBLIC_URL', '');
    const { db, close } = await createTestDb();
    closeDb = close;
    database = db;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      // These tests sign up more people than the rate limit allows.
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ disks: { default: disk } })
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await closeDb();
  });

  const server = () => app.getHttpServer();

  async function signUp(name: string) {
    const res = await request(server())
      .post('/auth/sign-up')
      .send({
        email: `${name.toLowerCase()}${++n}@media.test`,
        password: 'correct horse battery',
        displayName: name,
      })
      .expect(201);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.includes('sid='))!
      .split(';')[0];
    return { id: res.body.id as string, cookie };
  }

  /** The path under `/media` an image URL points at. */
  const mediaPath = (url: string) => url.replace(/^\/api/, '');

  it('uploads, serves, replaces and removes a profile picture', async () => {
    const alice = await signUp('Alice');

    const first = await request(server())
      .put('/me/avatar')
      .set('Cookie', alice.cookie)
      .attach('image', PNG, 'me.png')
      .expect(200);
    expect(first.body.avatarUrl).toMatch(
      /^\/api\/media\/avatars\/[0-9a-f-]{36}\.png$/,
    );
    expect(first.body).not.toHaveProperty('avatarKey');

    // Served publicly, as an image, cacheable forever.
    const served = await request(server())
      .get(mediaPath(first.body.avatarUrl))
      .expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(served.body as Buffer, PNG)).toBe(0);

    // /auth/me shows it too.
    const me = await request(server())
      .get('/auth/me')
      .set('Cookie', alice.cookie)
      .expect(200);
    expect(me.body.avatarUrl).toBe(first.body.avatarUrl);

    // A new one replaces the old, which is deleted.
    const second = await request(server())
      .put('/me/avatar')
      .set('Cookie', alice.cookie)
      .attach('image', PNG, 'me2.png')
      .expect(200);
    expect(second.body.avatarUrl).not.toBe(first.body.avatarUrl);
    await request(server()).get(mediaPath(first.body.avatarUrl)).expect(404);

    const removed = await request(server())
      .delete('/me/avatar')
      .set('Cookie', alice.cookie)
      .expect(200);
    expect(removed.body.avatarUrl).toBeNull();
    expect(disk.keys()).toEqual([]);
  });

  it('refuses what is not an image, too big, missing, or anonymous', async () => {
    const bob = await signUp('Bob');
    const before = disk.keys().length;

    // A text file named .png: the bytes decide, not the name.
    await request(server())
      .put('/me/avatar')
      .set('Cookie', bob.cookie)
      .attach('image', Buffer.from('not really a picture'), 'fake.png')
      .expect(415);
    await request(server())
      .put('/me/avatar')
      .set('Cookie', bob.cookie)
      .attach(
        'image',
        Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]),
        'big.png',
      )
      .expect(413);
    const missing = await request(server())
      .put('/me/avatar')
      .set('Cookie', bob.cookie)
      .field('other', 'x')
      .expect(400);
    expect(JSON.stringify(missing.body.message)).toContain('image');
    await request(server())
      .put('/me/avatar')
      .attach('image', PNG, 'me.png')
      .expect(401);

    expect(disk.keys().length).toBe(before);
    // Only names this app makes are served.
    await request(server()).get('/media/avatars/..%2F..%2Fsecret').expect(404);
    await request(server()).get('/media/other/x.png').expect(404);
  });

  it('lets admins edit a song writer and their photo', async () => {
    const admin = await signUp('Admin');
    const user = await signUp('User');
    await database
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, admin.id));
    const before = disk.keys().length;

    const song = await request(server())
      .post('/admin/catalog')
      .set('Cookie', admin.cookie)
      .send({
        title: 'Demo Hymn',
        writers: [{ name: 'Ada Writer' }, { name: 'Ben Writer' }],
      })
      .expect(201);
    const url = `/admin/writers/${song.body.writers[0].id}`;
    const edit = (body: object) =>
      request(server()).patch(url).set('Cookie', admin.cookie).send(body);
    const upload = (who: { cookie: string }, to = url) =>
      request(server())
        .put(`${to}/photo`)
        .set('Cookie', who.cookie)
        .attach('image', PNG, 'ada.png');

    // Admins only, and a refused upload leaves nothing behind.
    await request(server()).get(url).set('Cookie', user.cookie).expect(403);
    await request(server())
      .patch(url)
      .set('Cookie', user.cookie)
      .send({ bio: 'x' })
      .expect(403);
    await upload(user).expect(403);
    await upload(
      admin,
      '/admin/writers/00000000-0000-4000-8000-000000000000',
    ).expect(404);
    expect(disk.keys().length).toBe(before);

    const edited = await edit({
      name: '  Ada   Q. Writer ',
      bio: 'Wrote demo hymns.',
      bornYear: 1725,
      diedYear: 1807,
      origin: 'Demo Town',
      websiteUrl: 'https://example.com/ada',
    }).expect(200);
    expect(edited.body).toMatchObject({
      name: 'Ada Q. Writer',
      bornYear: 1725,
      songs: [
        { id: song.body.id, title: 'Demo Hymn', role: 'words_and_music' },
      ],
    });
    await edit({ name: 'ben writer' }).expect(409);
    await edit({ diedYear: 1700 }).expect(400);
    await edit({ bornYear: 1900 }).expect(400);
    await edit({ websiteUrl: 'javascript:alert(1)' }).expect(400);
    const cleared = await edit({ bio: null }).expect(200);
    expect(cleared.body).toMatchObject({ bio: null, origin: 'Demo Town' });

    // Other users can read it, without songs that aren't published.
    const readUrl = url.replace('/admin', '');
    const read = () =>
      request(server()).get(readUrl).set('Cookie', user.cookie).expect(200);
    expect((await read()).body).toMatchObject({
      name: 'Ada Q. Writer',
      origin: 'Demo Town',
      songs: [{ title: 'Demo Hymn' }],
    });
    const setStatus = (status: string) =>
      request(server())
        .patch(`/admin/catalog/${song.body.id}`)
        .set('Cookie', admin.cookie)
        .send({ status })
        .expect(200);
    const list = async (query: string) =>
      (
        await request(server())
          .get(`/writers/directory${query}`)
          .set('Cookie', user.cookie)
          .expect(200)
      ).body as { name: string; songCount: number }[];
    const counts = async () =>
      (await list('')).map((w) => [w.name, w.songCount]);
    const benId = song.body.writers[1].id as string;
    const verify = (verified: boolean) =>
      request(server())
        .patch(`/admin/writers/${benId}`)
        .set('Cookie', admin.cookie)
        .send({ verified })
        .expect(200);
    expect(await counts()).toEqual([
      ['Ada Q. Writer', 1],
      ['Ben Writer', 1],
    ]);
    expect(await list('?limit=1&offset=1')).toMatchObject([
      { name: 'Ben Writer' },
    ]);
    expect(await list('?q=ADA')).toMatchObject([
      { name: 'Ada Q. Writer', origin: 'Demo Town', photoUrl: null },
    ]);
    await request(server()).get('/writers/directory').expect(401);

    await setStatus('draft');
    expect((await read()).body.songs).toEqual([]);
    expect(await counts()).toEqual([]);
    // Verified authors are listed anyway, and first.
    await verify(true);
    expect(await counts()).toEqual([['Ben Writer', 0]]);
    await setStatus('published');
    expect(await counts()).toEqual([
      ['Ben Writer', 1],
      ['Ada Q. Writer', 1],
    ]);
    await verify(false);
    await setStatus('published');
    await request(server()).get(readUrl).expect(401);

    const first = await upload(admin).expect(200);
    expect(first.body.photoUrl).toMatch(/^\/api\/media\/writers\//);
    expect(first.body).not.toHaveProperty('photoKey');
    await request(server()).get(mediaPath(first.body.photoUrl)).expect(200);
    // Everyone sees the name and photo with the song.
    const found = await request(server())
      .get('/catalog?q=demo hymn')
      .set('Cookie', user.cookie)
      .expect(200);
    expect(found.body[0].writers[0]).toMatchObject({
      name: 'Ada Q. Writer',
      photoUrl: first.body.photoUrl,
    });

    const second = await upload(admin).expect(200);
    expect(second.body.photoUrl).not.toBe(first.body.photoUrl);
    expect(disk.keys().length).toBe(before + 1);
    const removed = await request(server())
      .delete(`${url}/photo`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(removed.body.photoUrl).toBeNull();
    expect(disk.keys().length).toBe(before);
  });

  it('lets admins merge duplicate writers and delete unused ones', async () => {
    const admin = await signUp('Admin');
    const user = await signUp('User');
    await database
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, admin.id));
    const before = disk.keys().length;
    const send = (
      who: { cookie: string },
      method: 'get' | 'post' | 'patch' | 'delete',
      url: string,
      body?: object,
    ) => request(server())[method](url).set('Cookie', who.cookie).send(body);
    const photo = (id: string) =>
      request(server())
        .put(`/admin/writers/${id}/photo`)
        .set('Cookie', admin.cookie)
        .attach('image', PNG, 'a.png')
        .expect(200);
    const addSong = async (title: string, writers: object[]) =>
      (
        await send(user, 'post', '/songs', {
          title,
          theme: 'love',
          writers,
        }).expect(201)
      ).body as { id: string; writers: { id: string }[] };

    const both = await addSong('Both', [
      { name: 'M. Dup', role: 'words' },
      { name: 'Other Person' },
      { name: 'Mary Kept', role: 'music' },
    ]);
    const single = await addSong('Single', [{ name: 'm. dup', role: 'words' }]);
    const [dup, , kept] = both.writers.map((w) => w.id);
    await send(admin, 'post', '/admin/catalog', {
      title: 'Merge Hymn',
      writers: [{ writerId: dup }],
    }).expect(201);
    await send(admin, 'patch', `/admin/writers/${dup}`, {
      bio: 'From the duplicate.',
      origin: 'Elsewhere',
      verified: true,
    }).expect(200);
    await send(admin, 'patch', `/admin/writers/${kept}`, {
      origin: 'Kept Town',
    }).expect(200);
    await photo(dup);
    await photo(kept);

    const merge = (who: { cookie: string }, intoId: string) =>
      send(who, 'post', `/admin/writers/${dup}/merge`, { intoId });
    await merge(user, kept).expect(403);
    await merge(admin, dup).expect(400);
    await merge(admin, '00000000-0000-4000-8000-000000000000').expect(404);
    await send(admin, 'delete', `/admin/writers/${dup}`).expect(409);

    const merged = (await merge(admin, kept).expect(200)).body;
    expect(merged).toMatchObject({
      name: 'Mary Kept',
      verified: true,
      bio: 'From the duplicate.',
      origin: 'Kept Town',
      creditCount: 3,
      songs: [{ title: 'Merge Hymn' }],
    });
    expect(disk.keys().length).toBe(before + 1); // the duplicate's photo is gone
    const creditsOf = async (id: string) =>
      (
        (await send(user, 'get', `/songs/${id}`).expect(200)).body.writers as {
          name: string;
          role: string;
        }[]
      ).map((w) => [w.name, w.role]);
    expect(await creditsOf(both.id)).toEqual([
      ['Mary Kept', 'words_and_music'],
      ['Other Person', 'words_and_music'],
    ]);
    expect(await creditsOf(single.id)).toEqual([['Mary Kept', 'words']]);
    await send(admin, 'get', `/admin/writers/${dup}`).expect(404);

    // A name only a private song used: admins see it, the public list doesn't.
    const names = async (who: { cookie: string }, url: string) =>
      (
        (await send(who, 'get', url).expect(200)).body as {
          id: string;
          name: string;
        }[]
      ).map((w) => w.name);
    expect(await names(user, '/writers/directory?q=other')).toEqual([]);
    expect(await names(admin, '/admin/writers?q=other')).toEqual([
      'Other Person',
    ]);
    expect(await names(admin, '/admin/writers?q=other&filter=unused')).toEqual(
      [],
    );
    await send(user, 'get', '/admin/writers').expect(403);

    await send(user, 'patch', `/songs/${both.id}`, { writers: [] }).expect(200);
    const [unused] = (
      await send(admin, 'get', '/admin/writers?filter=unused').expect(200)
    ).body as { id: string; name: string; creditCount: number }[];
    expect(unused).toMatchObject({ name: 'Other Person', creditCount: 0 });
    await send(user, 'delete', `/admin/writers/${unused.id}`).expect(403);
    await send(admin, 'delete', `/admin/writers/${unused.id}`).expect(204);
    expect(await names(admin, '/admin/writers?filter=unused')).toEqual([]);
  });

  it('credits your own songs to you, with your name and picture', async () => {
    const admin = await signUp('Owner');
    await database
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, admin.id));
    const me = await signUp('Sam Singer'.replace(' ', ''));
    const twin = await signUp('SamSinger');
    const as = (
      who: { cookie: string },
      method: 'get' | 'post' | 'patch',
      url: string,
      body?: object,
    ) => request(server())[method](url).set('Cookie', who.cookie).send(body);
    type Credit = { id: string; name: string; photoUrl: string | null };
    const compose = async (who: { cookie: string }, writers: object[]) =>
      (await as(who, 'post', '/songs', { title: 'Mine', writers }).expect(201))
        .body as { id: string; writers: Credit[] };
    const avatar = async () =>
      (
        await request(server())
          .put('/me/avatar')
          .set('Cookie', me.cookie)
          .attach('image', PNG, 'a.png')
          .expect(200)
      ).body.avatarUrl as string;

    const firstPicture = await avatar();
    // The name exists already, added by someone else: it isn't taken over.
    const typed = await compose(admin, [{ name: 'SamSinger' }]);
    const song = await compose(me, [{ me: true }]);
    expect(song.writers).toMatchObject([
      { name: 'SamSinger', photoUrl: firstPicture, verified: false },
    ]);
    const mine = song.writers[0].id;
    expect(mine).not.toBe(typed.writers[0].id);
    // One entry per person, reused; the same name on another account is another.
    expect((await compose(me, [{ me: true }])).writers[0].id).toBe(mine);
    const other = (await compose(twin, [{ me: true }])).writers[0].id;
    expect([mine, typed.writers[0].id]).not.toContain(other);
    // Typing the name still finds the shared entry.
    expect((await compose(twin, [{ name: 'samsinger' }])).writers[0].id).toBe(
      typed.writers[0].id,
    );

    // A new picture and name show on songs already saved.
    const credit = async () =>
      (await as(me, 'get', `/songs/${song.id}`).expect(200)).body
        .writers[0] as Credit;
    const secondPicture = await avatar();
    await as(me, 'patch', '/me', { displayName: 'Sam S.' }).expect(200);
    expect(await credit()).toMatchObject({
      name: 'Sam S.',
      photoUrl: secondPicture,
    });

    // Once verified, a rename can't borrow the badge for another name.
    const details = await as(admin, 'patch', `/admin/writers/${mine}`, {
      verified: true,
    }).expect(200);
    expect(details.body).toMatchObject({ photoFromProfile: true });
    await as(me, 'patch', '/me', { displayName: 'Famous Name' }).expect(200);
    expect(await credit()).toMatchObject({ name: 'Sam S.' });

    // Merging keeps the link to the account, and never joins two accounts.
    const merge = (from: string, intoId: string) =>
      as(admin, 'post', `/admin/writers/${from}/merge`, { intoId });
    await merge(other, mine).expect(409);
    await merge(mine, typed.writers[0].id).expect(200);
    expect((await compose(me, [{ me: true }])).writers[0].id).toBe(
      typed.writers[0].id,
    );
  });

  it('credits a band’s own songs to the band, with its name and cover', async () => {
    const owner = await signUp('Owner');
    const other = await signUp('Other');
    const as = (
      who: { cookie: string },
      method: 'get' | 'post' | 'patch' | 'delete',
      url: string,
      body?: object,
    ) => request(server())[method](url).set('Cookie', who.cookie).send(body);
    const addBand = async (who: { cookie: string }) =>
      (await as(who, 'post', '/bands', { name: 'The Twins' }).expect(201)).body
        .id as string;
    const compose = (who: { cookie: string }, body: object) =>
      as(who, 'post', '/songs', { title: 'Ours', ...body });
    const byBand = { writers: [{ band: true }] };

    const bandId = await addBand(owner);
    const cover = (
      await request(server())
        .put(`/bands/${bandId}/cover`)
        .set('Cookie', owner.cookie)
        .attach('image', PNG, 'c.png')
        .expect(200)
    ).body.coverImageUrl as string;

    const song = (await compose(owner, { bandId, ...byBand }).expect(201)).body;
    expect(song.writers).toMatchObject([
      { name: 'The Twins', photoUrl: cover },
    ]);
    const again = await compose(owner, { bandId, ...byBand }).expect(201);
    expect(again.body.writers[0].id).toBe(song.writers[0].id);
    // Not for personal songs, nor for a band you aren't in.
    await compose(owner, byBand).expect(400);
    await compose(other, { bandId, ...byBand }).expect(404);

    // Another band, and a typed name, can be called the same.
    const otherBand = await addBand(other);
    const theirs = await compose(other, {
      bandId: otherBand,
      ...byBand,
    }).expect(201);
    expect(theirs.body.writers[0].id).not.toBe(song.writers[0].id);

    await as(owner, 'patch', `/bands/${bandId}`, { name: 'New Twins' }).expect(
      200,
    );
    const copy = (
      await as(owner, 'post', `/songs/${song.id}/copy`, {
        bandId: null,
      }).expect(201)
    ).body;
    expect(copy.writers).toMatchObject([{ name: 'New Twins' }]);

    // Deleting bands leaves their entries on copied songs, even with equal names.
    await as(owner, 'patch', `/bands/${bandId}`, { name: 'The Twins' }).expect(
      200,
    );
    await as(owner, 'delete', `/bands/${bandId}`).expect(204);
    await as(other, 'delete', `/bands/${otherBand}`).expect(204);
    const left = await as(owner, 'get', `/songs/${copy.id}`).expect(200);
    expect(left.body.writers).toMatchObject([
      { name: 'The Twins', photoUrl: null },
    ]);
  });

  it('turns a name you typed for yourself into your own entry', async () => {
    const me = await signUp('Typist');
    const compose = async (writers: object[]) =>
      (
        await request(server())
          .post('/songs')
          .set('Cookie', me.cookie)
          .send({ title: 'Mine', writers })
          .expect(201)
      ).body.writers[0].id as string;
    const typed = await compose([{ name: 'typist' }]);
    expect(await compose([{ me: true }])).toBe(typed);
  });

  it('lets band managers set a cover, deleted with the band', async () => {
    const owner = await signUp('Owner');
    const member = await signUp('Member');
    const band = (
      await request(server())
        .post('/bands')
        .set('Cookie', owner.cookie)
        .send({ name: 'Cover Band' })
        .expect(201)
    ).body;
    await request(server())
      .post(`/bands/${band.id}/members`)
      .set('Cookie', owner.cookie)
      .send({ email: `member${n}@media.test` })
      .expect(201);

    const before = disk.keys().length;
    // Covers are limited to 500 KB.
    await request(server())
      .put(`/bands/${band.id}/cover`)
      .set('Cookie', owner.cookie)
      .attach(
        'image',
        Buffer.concat([PNG, Buffer.alloc(501 * 1024)]),
        'big.png',
      )
      .expect(413);
    // A plain member can't, and the upload isn't kept.
    await request(server())
      .put(`/bands/${band.id}/cover`)
      .set('Cookie', member.cookie)
      .attach('image', PNG, 'cover.png')
      .expect(403);
    expect(disk.keys().length).toBe(before);

    const set = await request(server())
      .put(`/bands/${band.id}/cover`)
      .set('Cookie', owner.cookie)
      .attach('image', PNG, 'cover.png')
      .expect(200);
    expect(set.body.coverImageUrl).toMatch(/^\/api\/media\/band-covers\//);
    const listed = await request(server())
      .get('/bands')
      .set('Cookie', member.cookie)
      .expect(200);
    expect(listed.body[0].coverImageUrl).toBe(set.body.coverImageUrl);
    expect(disk.keys().length).toBe(before + 1);

    await request(server())
      .delete(`/bands/${band.id}`)
      .set('Cookie', owner.cookie)
      .expect(204);
    expect(disk.keys().length).toBe(before);
  });
});
