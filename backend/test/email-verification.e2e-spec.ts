import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  InMemoryMailTransport,
  MailProviderError,
  MailTransport,
} from '@nestjs/mail';
import { ThrottlerStorage } from '@nestjs/throttler';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { emailTokens, users } from '../src/db/schema.js';
import type { Database } from '../src/db/types.js';
import { createTestDb } from './support/test-db.js';

describe('Email verification (e2e)', () => {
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

  const server = () => app.getHttpServer();

  async function signUp() {
    const email = `user${++n}@mail.test`;
    const res = await request(server())
      .post('/auth/sign-up')
      .send({ email, password: 'correct horse battery', displayName: 'User' })
      .expect(201);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.includes('sid='))!
      .split(';')[0];
    return { id: res.body.id as string, email, cookie };
  }
  const send = (cookie: string) =>
    request(server()).post('/auth/email/verification').set('Cookie', cookie);
  const verify = (token: string) =>
    request(server()).post('/auth/email/verify').send({ token });
  const isVerified = async (cookie: string) =>
    (await request(server()).get('/auth/me').set('Cookie', cookie).expect(200))
      .body.emailVerified as boolean;
  const tokenFor = (email: string) => {
    const link = mailbox.assertSent({ to: email }).link('/verify-email');
    expect(link.origin).toBe('https://app.test');
    return link.searchParams.get('token')!;
  };

  it('verifies the address with the emailed link, once', async () => {
    const user = await signUp();
    expect(await isVerified(user.cookie)).toBe(false);
    await send(user.cookie).expect(204);
    const token = tokenFor(user.email);
    // Only its hash is stored.
    const rows = await db.select().from(emailTokens);
    expect(JSON.stringify(rows)).not.toContain(token);

    // No cookie: the link may be opened on another device.
    const res = await verify(token).expect(200);
    expect(res.body).toEqual({ email: user.email });
    expect(await isVerified(user.cookie)).toBe(true);
    await verify(token).expect(400);

    mailbox.clear();
    await send(user.cookie).expect(409);
    mailbox.assertNotSent();
  });

  it('refuses expired and made-up links, and links to an old address', async () => {
    const user = await signUp();
    await verify('made-up').expect(400);
    await request(server()).post('/auth/email/verify').send({}).expect(400);

    await send(user.cookie).expect(204);
    await db.update(emailTokens).set({ expiresAt: new Date(Date.now() - 1) });
    await verify(tokenFor(user.email)).expect(400);

    mailbox.clear();
    await send(user.cookie).expect(204);
    await db
      .update(users)
      .set({ email: 'moved@mail.test' })
      .where(eq(users.id, user.id));
    await verify(tokenFor(user.email)).expect(400);
    expect(await isVerified(user.cookie)).toBe(false);
  });

  it('needs a signed-in user to send, and says when the email could not go out', async () => {
    await request(server()).post('/auth/email/verification').expect(401);
    const user = await signUp();
    mailbox.failNext(
      new MailProviderError({
        provider: 'ses',
        status: 400,
        providerCode: 'MessageRejected',
        detail: 'Email address is not verified',
      }),
    );
    const res = await send(user.cookie).expect(503);
    expect(res.body.message).toContain('couldn’t send');
    expect(JSON.stringify(res.body)).not.toContain('MessageRejected');
  });
});
