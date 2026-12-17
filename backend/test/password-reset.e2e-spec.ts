import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { emailTokens } from '../src/db/schema.js';
import type { Database } from '../src/db/types.js';
import { createTestDb } from './support/test-db.js';

const OLD = 'correct horse battery';
const NEW = 'a brand new password';

describe('Password reset (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let db: Database;
  const mailbox = new InMemoryMailTransport();
  let n = 0;

  beforeAll(async () => {
    vi.stubEnv('APP_URL', 'https://app.test/');
    ({ db, close: closeDb } = await createTestDb());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .overrideProvider(MailTransport)
      .useValue(mailbox)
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
  beforeEach(() => mailbox.clear());
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await closeDb();
  });

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const me = (cookie: string) =>
    request(app.getHttpServer()).get('/auth/me').set('Cookie', cookie);
  const cookieOf = (res: request.Response) =>
    ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.includes('sid='))!
      .split(';')[0];
  const login = (email: string, password: string) =>
    post('/auth/login', { email, password });
  const reset = (token: string, password = NEW) =>
    post('/auth/password/reset', { token, password });

  async function signUp() {
    const email = `reset${++n}@mail.test`;
    const res = await post('/auth/sign-up', {
      email,
      password: OLD,
      displayName: 'User',
    }).expect(201);
    return { email, cookie: cookieOf(res) };
  }

  /** The email goes out after the response. */
  async function requestToken(email: string) {
    mailbox.clear();
    await post('/auth/password/forgot', { email }).expect(204);
    const to = email.toLowerCase();
    const link = await vi.waitFor(() =>
      mailbox.assertSent({ to }).link('/reset-password'),
    );
    expect(link.origin).toBe('https://app.test');
    return link.searchParams.get('token')!;
  }

  it('sets a new password, signs in here and out everywhere else', async () => {
    const user = await signUp();
    const token = await requestToken(user.email.toUpperCase());
    expect(JSON.stringify(await db.select().from(emailTokens))).not.toContain(
      token,
    );
    // A password that breaks the rules doesn't use up the link.
    await reset(token, 'short').expect(400);

    const res = await reset(token).expect(200);
    // The link proved the address.
    expect(res.body).toMatchObject({ email: user.email, emailVerified: true });
    expect(res.body).not.toHaveProperty('passwordHash');
    await me(cookieOf(res)).expect(200);
    await me(user.cookie).expect(401);
    await login(user.email, OLD).expect(401);
    await login(user.email, NEW).expect(200);
    await reset(token, 'yet another password').expect(400);
  });

  it('answers the same for an unknown address, and sends nothing', async () => {
    const known = await signUp();
    const a = await post('/auth/password/forgot', { email: known.email });
    const b = await post('/auth/password/forgot', { email: 'no@mail.test' });
    expect([b.status, b.text]).toEqual([a.status, a.text]);
    await vi.waitFor(() => mailbox.assertSent({ to: known.email }));
    // Requests are handled in order of arrival; give the second its turn.
    await new Promise((resolve) => setTimeout(resolve, 200));
    mailbox.assertNotSent({ to: 'no@mail.test' });
    await post('/auth/password/forgot', { email: 'nope' }).expect(400);
  });

  it('refuses made-up and expired links, and others sent before a reset', async () => {
    const user = await signUp();
    await reset('made-up').expect(400);

    const expired = await requestToken(user.email);
    await db.update(emailTokens).set({ expiresAt: new Date(Date.now() - 1) });
    await reset(expired).expect(400);

    const first = await requestToken(user.email);
    const second = await requestToken(user.email);
    await reset(second).expect(200);
    await reset(first, 'from the older link').expect(400);
    await login(user.email, NEW).expect(200);
  });
});
