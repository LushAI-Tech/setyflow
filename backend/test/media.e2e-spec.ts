import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { createTestDb } from './support/test-db.js';

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('Image uploads (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  const disk = new InMemoryDisk();
  let n = 0;

  beforeAll(async () => {
    // The default URLs, whatever the developer's .env says.
    vi.stubEnv('MEDIA_PUBLIC_URL', '');
    const { db, close } = await createTestDb();
    closeDb = close;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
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
