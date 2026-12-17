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

describe('Band invite links (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let n = 0;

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

  const as = (
    who: Agent,
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    url: string,
    body?: object,
  ) =>
    request(app.getHttpServer())
      [method](url)
      .set('Cookie', who.cookie)
      .send(body);
  const addBand = async (who: Agent, name: string) =>
    (await as(who, 'post', '/bands', { name }).expect(201)).body.id as string;

  it('lets people join with the link until it changes', async () => {
    const owner = await signUp('Olga');
    const admin = await signUp('Adam');
    const bandId = await addBand(owner, 'Link Band');
    await as(owner, 'post', `/bands/${bandId}/members`, {
      email: admin.email,
      role: 'admin',
    }).expect(201);
    const link = `/bands/${bandId}/invite-link`;
    const create = async (who: Agent) =>
      (await as(who, 'put', link).expect(200)).body.inviteToken as string;

    expect(
      (await as(owner, 'get', `/bands/${bandId}`)).body.inviteToken,
    ).toBeNull();
    const token = await create(owner);
    expect(token).toMatch(/^[A-Za-z0-9_-]{24}$/);

    // Anyone with the link sees the band, but no ids or people.
    const { body } = await request(app.getHttpServer())
      .get(`/band-invites/${token}`)
      .expect(200);
    expect(body).toEqual({
      name: 'Link Band',
      theme: 'any',
      coverImageUrl: null,
      memberCount: 2,
    });

    // Joining takes an account.
    const join = `/band-invites/${token}/join`;
    await request(app.getHttpServer()).post(join).expect(401);
    const fan = await signUp('Faye');
    await as(fan, 'get', `/bands/${bandId}`).expect(404);
    expect((await as(fan, 'post', join).expect(200)).body).toEqual({ bandId });
    const joined = (await as(fan, 'get', `/bands/${bandId}`).expect(200)).body;
    expect(joined.myRole).toBe('member');
    expect(joined.members).toHaveLength(3);

    // Members neither see nor manage the link.
    expect(joined.inviteToken).toBeNull();
    await as(fan, 'put', link).expect(403);
    await as(fan, 'delete', link).expect(403);

    // Already in: the role stays.
    await as(fan, 'post', join).expect(200);
    await as(owner, 'post', join).expect(200);
    expect(
      (await as(owner, 'get', `/bands/${bandId}`).expect(200)).body.myRole,
    ).toBe('owner');

    // A new link retires the old one; turning it off retires both.
    const second = await create(admin);
    const late = await signUp('Lars');
    await as(late, 'post', join).expect(404);
    await as(late, 'get', `/band-invites/${token}`).expect(404);
    expect(
      (await as(owner, 'delete', link).expect(200)).body.inviteToken,
    ).toBeNull();
    await as(late, 'post', `/band-invites/${second}/join`).expect(404);
    await as(late, 'get', '/band-invites/nope').expect(400);
    await as(late, 'get', `/bands/${bandId}`).expect(404);
  });
});
