import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { users } from '../src/db/schema.js';
import type { Database } from '../src/db/types.js';
import { createTestDb } from './support/test-db.js';

/** The `name=value` part of the session cookie a response set. */
function sessionCookie(res: request.Response): string {
  const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = setCookie.find((c) => c.includes('sid='));
  if (!cookie)
    throw new Error(`no session cookie in ${JSON.stringify(setCookie)}`);
  return cookie.split(';')[0];
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let closeDb: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close: closeDb } = await createTestDb());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // In-memory Postgres instead of DATABASE_URL: the test never touches a real database.
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      // Cheaper scrypt cost so the suite stays fast.
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await closeDb();
  });

  const api = () => request(app.getHttpServer());
  const signUp = (body: object) => api().post('/auth/sign-up').send(body);
  const login = (body: object) => api().post('/auth/login').send(body);

  it('signs up, sets a session cookie, and never returns the password hash', async () => {
    const res = await signUp({
      email: '  Ada@Example.com ',
      password: 'correct horse battery',
      displayName: 'Ada',
    }).expect(201);

    expect(res.body).toMatchObject({
      email: 'ada@example.com',
      displayName: 'Ada',
      emailVerified: false,
      avatarUrl: null,
    });
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);

    const me = await api()
      .get('/auth/me')
      .set('Cookie', sessionCookie(res))
      .expect(200);
    expect(me.body.email).toBe('ada@example.com');
  });

  it('rejects a second account for the same email in any casing (409)', async () => {
    const res = await signUp({
      email: 'ADA@example.com',
      password: 'another password',
      displayName: 'Ada 2',
    }).expect(409);
    expect(res.body.message).toBe('An account with this email already exists');
  });

  it('validates the sign-up body (400 with field messages)', async () => {
    const res = await signUp({
      email: 'not-an-email',
      password: 'short',
      displayName: '',
    }).expect(400);
    expect(res.body.message).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Enter a valid email address'),
        expect.stringContaining('at least 8 characters'),
        expect.stringContaining('Display name is required'),
      ]),
    );
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const wrong = await login({
      email: 'ada@example.com',
      password: 'nope nope',
    }).expect(401);
    const unknown = await login({
      email: 'nobody@example.com',
      password: 'nope nope',
    }).expect(401);
    expect(wrong.body.message).toBe('Invalid email or password');
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('refuses password login for a Google-only account (no password set)', async () => {
    await db
      .insert(users)
      .values({ email: 'gina@example.com', displayName: 'Gina' });
    await login({
      email: 'gina@example.com',
      password: 'anything at all',
    }).expect(401);
  });

  it('logs in (any email casing), records the login, and logs out', async () => {
    const res = await login({
      email: 'ADA@EXAMPLE.COM',
      password: 'correct horse battery',
    }).expect(200);
    expect(res.body.email).toBe('ada@example.com');
    const cookie = sessionCookie(res);

    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'ada@example.com'));
    expect(row.lastLoginAt).toBeInstanceOf(Date);

    await api().get('/auth/me').set('Cookie', cookie).expect(200);
    await api().post('/auth/logout').set('Cookie', cookie).expect(204);
    await api().get('/auth/me').set('Cookie', cookie).expect(401);
  });

  it('updates your display name, and only yours', async () => {
    await api().patch('/me').send({ displayName: 'Nope' }).expect(401);
    const cookie = sessionCookie(
      await login({
        email: 'ada@example.com',
        password: 'correct horse battery',
      }).expect(200),
    );
    const res = await api()
      .patch('/me')
      .set('Cookie', cookie)
      .send({ displayName: '  Ada King  ', email: 'evil@example.com' })
      .expect(200);
    expect(res.body).toMatchObject({
      displayName: 'Ada King',
      email: 'ada@example.com',
    });
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(
      (await api().get('/auth/me').set('Cookie', cookie)).body.displayName,
    ).toBe('Ada King');
    await api()
      .patch('/me')
      .set('Cookie', cookie)
      .send({ displayName: '   ' })
      .expect(400);
  });

  it('requires a session for /auth/me', async () => {
    await api().get('/auth/me').expect(401);
  });

  it('rate-limits login attempts (429)', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await login({ email: 'ada@example.com', password: 'guessing' }))
        .status;
    }
    expect(last).toBe(429);
  });
});
