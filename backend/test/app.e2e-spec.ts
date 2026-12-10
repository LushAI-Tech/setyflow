import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { createTestDb } from './support/test-db.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;

  beforeEach(async () => {
    // In-memory Postgres, never the DATABASE_URL in .env.
    const { db, close } = await createTestDb();
    closeDb = close;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  afterEach(async () => {
    await app.close();
    await closeDb();
  });
});
