import { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { createTestDb } from './support/test-db.js';

const ORIGIN = 'https://app.example.com';

describe('CORS (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;

  beforeAll(async () => {
    vi.stubEnv('FRONTEND_ORIGINS', `http://localhost:5173, ${ORIGIN}`);
    const { db, close } = await createTestDb();
    closeDb = close;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await closeDb();
    vi.unstubAllEnvs();
  });

  const preflight = (origin: string) =>
    request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

  it('allows a listed origin to send credentials', async () => {
    const res = await preflight(ORIGIN).expect(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('adds the headers to error responses too', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Origin', ORIGIN)
      .expect(401);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('does not allow other origins', async () => {
    const res = await preflight('https://evil.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
