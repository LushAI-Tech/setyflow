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

describe('Finding people to add (e2e)', () => {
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

  const as = (who: Agent, method: 'get' | 'post', url: string, body?: object) =>
    request(app.getHttpServer())
      [method](url)
      .set('Cookie', who.cookie)
      .send(body);
  const addBand = async (who: Agent, name: string) =>
    (await as(who, 'post', '/bands', { name }).expect(201)).body.id as string;
  const addMember = (who: Agent, bandId: string, email: string) =>
    as(who, 'post', `/bands/${bandId}/members`, { email });

  it('finds people to share a setlist with', async () => {
    const [owner, friend, member] = [
      await signUp('Harriet'),
      await signUp('Fabian'),
      await signUp('Merrin'),
    ];
    const bandId = await addBand(owner, 'House Band');
    await addMember(owner, bandId, member.email).expect(201);
    const create = async (body: object) =>
      (
        await as(owner, 'post', '/setlists', {
          name: 'Gig',
          eventDate: '2027-01-01',
          ...body,
        }).expect(201)
      ).body.id as string;
    const [solo, band] = [await create({}), await create({ bandId })];
    const find = async (id: string, q: string) =>
      (
        await as(
          owner,
          'get',
          `/setlists/${id}/share-candidates?q=${encodeURIComponent(q)}`,
        ).expect(200)
      ).body as { userId: string; email: string; added: boolean }[];

    const [found] = await find(solo, 'fabi');
    expect(found).toMatchObject({ email: 'f•••@test.local', added: false });
    const shares = `/setlists/${solo}/shares`;
    const { body } = await as(owner, 'post', shares, {
      userId: found.userId,
      role: 'viewer',
    }).expect(201);
    expect(body[0].user.email).toBe('f•••@test.local');
    expect(
      (await as(friend, 'get', shares).expect(200)).body[0].user.email,
    ).toBe(friend.email);
    await as(owner, 'post', shares, { userId: found.userId }).expect(409);
    await as(owner, 'post', shares, {
      userId: found.userId,
      bandId,
    }).expect(400);

    // A share with a whole band has no person: it mustn't upset the search.
    await as(owner, 'post', shares, { bandId }).expect(201);
    await signUp('Fabia');
    const fabs = (await as(
      owner,
      'get',
      `/bands/${bandId}/member-candidates?q=fabi`,
    ).expect(200)) as { body: { displayName: string }[] };
    // People you know first.
    expect(fabs.body.map((p) => p.displayName)).toEqual(['Fabian', 'Fabia']);

    // Guests, the owner and the band's members are there already.
    expect(await find(solo, 'fabian')).toMatchObject([{ added: true }]);
    expect(await find(solo, 'harriet')).toMatchObject([{ added: true }]);
    expect(await find(solo, '')).toMatchObject([
      { displayName: 'Merrin', added: false },
    ]);
    expect(await find(band, 'merrin')).toMatchObject([{ added: true }]);
    expect(await find(band, '')).toMatchObject([{ displayName: 'Fabian' }]);

    // Owners only.
    const url = `/setlists/${solo}/share-candidates`;
    await as(friend, 'get', url).expect(403);
    await as(member, 'get', url).expect(403);
    await as(await signUp('Nosy'), 'get', url).expect(404);
  });

  it('finds people by name or whole email, without giving emails away', async () => {
    const [owner, mate, guest, stranger] = [
      await signUp('Olive'),
      await signUp('Matty'),
      await signUp('Greta'),
      await signUp('Sten'),
    ];
    const bandId = await addBand(owner, 'New Band');
    const oldBand = await addBand(owner, 'Old Band');
    await addMember(owner, oldBand, mate.email).expect(201);
    const setlist = await as(owner, 'post', '/setlists', {
      name: 'Show',
      eventDate: '2027-01-01',
    }).expect(201);
    await as(owner, 'post', `/setlists/${setlist.body.id}/shares`, {
      email: guest.email,
      role: 'viewer',
    }).expect(201);

    const find = async (q: string) =>
      (
        (
          await as(
            owner,
            'get',
            `/bands/${bandId}/member-candidates?q=${encodeURIComponent(q)}`,
          ).expect(200)
        ).body as { displayName: string; added: boolean }[]
      ).map((p) => [p.displayName, p.added]);

    expect(await find('')).toEqual([
      ['Greta', false],
      ['Matty', false],
    ]);
    expect(await find('matt')).toEqual([['Matty', false]]);
    // Anyone by name, but not by one letter, part of an email or a wildcard.
    expect(await find('sten')).toEqual([['Sten', false]]);
    expect(await find('s')).toEqual([]);
    expect(await find(stranger.email.slice(0, -1))).toEqual([]);
    expect(await find('%%')).toEqual([]);
    expect(await find(stranger.email.toUpperCase())).toEqual([['Sten', false]]);
    expect(await find('nobody@test.local')).toEqual([]);

    await addMember(owner, bandId, 'nobody@test.local').expect(404);
    // Picked by name: added by id, and the email stays hidden everywhere.
    const [found] = (
      await as(
        owner,
        'get',
        `/bands/${bandId}/member-candidates?q=matt`,
      ).expect(200)
    ).body as { userId: string; email: string }[];
    expect(found.email).toBe('m•••@test.local');
    const members = `/bands/${bandId}/members`;
    const { body: band } = await as(owner, 'post', members, {
      userId: found.userId,
    }).expect(201);
    expect(band.members.map((m: { email: string }) => m.email)).toEqual([
      owner.email,
      'm•••@test.local',
    ]);
    const { body: people } = await as(owner, 'post', '/setlists', {
      name: 'Band show',
      eventDate: '2027-01-01',
      bandId,
    }).expect(201);
    const access = await as(
      owner,
      'get',
      `/setlists/${people.id}/members`,
    ).expect(200);
    expect(JSON.stringify(access.body)).not.toContain(mate.email);
    await as(owner, 'post', members, {}).expect(400);
    await as(owner, 'post', members, {
      userId: '00000000-0000-4000-8000-000000000000',
    }).expect(404);
    expect(await find('matt')).toEqual([['Matty', true]]);
    expect(await find(mate.email)).toEqual([['Matty', true]]);

    // Only for those who can add members.
    const url = `/bands/${bandId}/member-candidates`;
    await as(mate, 'get', url).expect(403);
    await as(stranger, 'get', url).expect(404);
  });
});
