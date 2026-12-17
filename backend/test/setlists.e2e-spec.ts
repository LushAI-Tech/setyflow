import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { setlists } from '../src/db/schema.js';
import type { Database } from '../src/db/types.js';
import { createTestDb } from './support/test-db.js';

type Agent = { id: string; email: string; cookie: string };

describe('Bands, songs and setlists (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let database: Database;
  let n = 0;

  beforeAll(async () => {
    const { db, close } = await createTestDb();
    closeDb = close;
    database = db;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      // This suite signs up many users; the sign-up limit is tested in auth.e2e-spec.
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

  const server = () => app.getHttpServer();

  async function signUp(name: string): Promise<Agent> {
    const email = `${name.toLowerCase()}${++n}@test.local`;
    const res = await request(server())
      .post('/auth/sign-up')
      .send({ email, password: 'correct horse battery', displayName: name })
      .expect(201);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.includes('sid='))!;
    return {
      id: res.body.id ?? res.body.user?.id,
      email,
      cookie: cookie.split(';')[0],
    };
  }

  /** Requests as `who`. */
  const as = (who: Agent) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', who.cookie),
    post: (url: string, body: object = {}) =>
      request(server()).post(url).set('Cookie', who.cookie).send(body),
    patch: (url: string, body: object) =>
      request(server()).patch(url).set('Cookie', who.cookie).send(body),
    put: (url: string, body: object) =>
      request(server()).put(url).set('Cookie', who.cookie).send(body),
    delete: (url: string) =>
      request(server()).delete(url).set('Cookie', who.cookie),
  });

  it('rejects anonymous requests', async () => {
    await request(server()).get('/setlists').expect(401);
    await request(server()).get('/bands').expect(401);
    await request(server()).get('/songs').expect(401);
  });

  it('counts a setlist whose date has passed as performed', async () => {
    const me = await signUp('Datekeeper');
    const create = async (eventDate: string) =>
      (
        await as(me)
          .post('/setlists', {
            name: `Show ${eventDate}`,
            eventDate,
          })
          .expect(201)
      ).body as { id: string; status: string };
    const past = await create('2020-05-01');
    const future = await create('2099-05-01');
    expect(past.status).toBe('performed');
    expect(future.status).toBe('draft');

    const list = (await as(me).get('/setlists').expect(200)).body as {
      id: string;
      status: string;
    }[];
    const statusOf = (id: string) => list.find((s) => s.id === id)?.status;
    expect(statusOf(past.id)).toBe('performed');
    expect(statusOf(future.id)).toBe('draft');

    // Moving the date ahead again brings back the status it was marked.
    const moved = (
      await as(me)
        .patch(`/setlists/${past.id}`, { eventDate: '2099-06-01' })
        .expect(200)
    ).body as { status: string };
    expect(moved.status).toBe('draft');
  });

  it('needs a date, but still lets older setlists without one be used', async () => {
    const me = await signUp('Dateless');
    const refused = await as(me)
      .post('/setlists', { name: 'No date' })
      .expect(400);
    expect(JSON.stringify(refused.body.message)).toContain('eventDate');

    // Made before dates were required.
    const [old] = await database
      .insert(setlists)
      .values({ name: 'Old show', ownerUserId: me.id, createdBy: me.id })
      .returning();
    const url = `/setlists/${old.id}`;
    const opened = (await as(me).get(url).expect(200)).body;
    expect(opened).toMatchObject({ eventDate: null, status: 'draft' });
    await as(me).patch(url, { status: 'ready' }).expect(200);

    await as(me).patch(url, { eventDate: '2099-01-01' }).expect(200);
    await as(me).patch(url, { eventDate: null }).expect(400);
    await as(me).post(`${url}/duplicate`, { name: 'Copy' }).expect(400);
  });

  it('shares a read-only public link that needs no sign-in', async () => {
    const [host, guest] = await Promise.all([signUp('Host'), signUp('Guest')]);
    const song = (
      await as(host)
        .post('/songs', {
          title: 'Public Song',
          key: 'G',
          chart: '[G]Hi',
          notes: 'private library note',
        })
        .expect(201)
    ).body as { id: string };
    const setlist = (
      await as(host)
        .post('/setlists', {
          name: 'Open Show',
          eventDate: '2099-01-01',
          venue: 'Hall',
          notes: 'pay is 200',
        })
        .expect(201)
    ).body as { id: string; publicToken: string | null };
    expect(setlist.publicToken).toBeNull();
    const url = `/setlists/${setlist.id}`;
    await as(host)
      .post(`${url}/items`, {
        type: 'song',
        songId: song.id,
        key: 'A',
        notes: 'count in',
      })
      .expect(201);
    await as(host)
      .post(`${url}/shares`, { email: guest.email, role: 'editor' })
      .expect(201);

    // Only owners turn it on, and only they see it.
    await as(guest).put(`${url}/public-link`, {}).expect(403);
    const { publicToken } = (
      await as(host).put(`${url}/public-link`, {}).expect(200)
    ).body as { publicToken: string };
    expect(publicToken).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect((await as(host).get(url)).body.publicToken).toBe(publicToken);
    expect((await as(guest).get(url)).body.publicToken).toBeNull();
    const listed = (await as(host).get('/setlists')).body as Record<
      string,
      unknown
    >[];
    expect(listed.find((l) => l.id === setlist.id)).not.toHaveProperty(
      'publicToken',
    );

    // Anyone with the link, no session.
    const open = await request(server())
      .get(`/public/setlists/${publicToken}`)
      .expect(200);
    expect(open.body).toMatchObject({
      name: 'Open Show',
      venue: 'Hall',
      band: null,
    });
    expect(open.body.items[0]).toMatchObject({
      type: 'song',
      title: 'Public Song',
      key: 'A',
      chartKey: 'G',
      chart: '[G]Hi',
      notes: 'count in',
    });
    const text = JSON.stringify(open.body);
    for (const secret of [
      setlist.id,
      song.id,
      host.id,
      guest.email,
      'pay is 200',
      'private library note',
    ])
      expect(text).not.toContain(secret);

    // A new secret retires the old link; turning it off retires both.
    const { publicToken: second } = (
      await as(host).put(`${url}/public-link`, {}).expect(200)
    ).body;
    expect(second).not.toBe(publicToken);
    await request(server()).get(`/public/setlists/${publicToken}`).expect(404);
    await request(server()).get(`/public/setlists/${second}`).expect(200);
    await as(host).delete(`${url}/public-link`).expect(204);
    await request(server()).get(`/public/setlists/${second}`).expect(404);
    await request(server()).get('/public/setlists/x').expect(400);
  });

  it('lets owners set what band members may do with a setlist, one by one too', async () => {
    const [boss, ann, ben, outsider] = await Promise.all([
      signUp('Boss'),
      signUp('Ann'),
      signUp('Ben'),
      signUp('Outsider'),
    ]);
    const band = (
      await as(boss).post('/bands', { name: 'Access Band' }).expect(201)
    ).body as { id: string };
    for (const who of [ann, ben])
      await as(boss)
        .post(`/bands/${band.id}/members`, { email: who.email })
        .expect(201);
    const setlist = (
      await as(boss)
        .post('/setlists', {
          bandId: band.id,
          name: 'Access Show',
          eventDate: '2099-01-01',
        })
        .expect(201)
    ).body as { id: string };
    const url = `/setlists/${setlist.id}`;
    const roleOf = async (who: Agent) => {
      const res = await as(who).get(url);
      return res.status === 404 ? null : (res.body.myRole as string);
    };
    const listed = async (who: Agent) =>
      (
        (await as(who).get('/setlists').expect(200)).body as { id: string }[]
      ).some((s) => s.id === setlist.id);

    // By default every member edits, as before.
    expect(await roleOf(ann)).toBe('editor');
    const people = (await as(boss).get(`${url}/members`).expect(200)).body;
    expect(people).toMatchObject({
      band: { id: band.id },
      memberAccess: 'editor',
    });
    expect(people.members[0]).toMatchObject({
      user: { id: boss.id, email: boss.email },
      bandRole: 'owner',
      role: 'owner',
    });
    // Members see each other, but not emails.
    const seen = (await as(ann).get(`${url}/members`).expect(200)).body;
    expect(seen.members[0].user).not.toHaveProperty('email');
    await as(outsider).get(`${url}/members`).expect(404);

    // Only owners change it.
    await as(ann)
      .patch(`${url}/members`, { memberAccess: 'viewer' })
      .expect(403);
    await as(boss)
      .patch(`${url}/members`, { memberAccess: 'viewer' })
      .expect(200);
    expect(await roleOf(ann)).toBe('viewer');
    await as(ann).patch(url, { name: 'Renamed' }).expect(403);

    // One member gets more than the default.
    const after = (
      await as(boss)
        .put(`${url}/members/${ann.id}`, { access: 'editor' })
        .expect(200)
    ).body;
    expect(
      after.members.find((m: { user: { id: string } }) => m.user.id === ann.id),
    ).toMatchObject({ override: 'editor', role: 'editor' });
    expect(await roleOf(ann)).toBe('editor');
    expect(await roleOf(ben)).toBe('viewer');
    await as(boss)
      .put(`${url}/members/${boss.id}`, { access: 'viewer' })
      .expect(400);
    await as(boss)
      .put(`${url}/members/${outsider.id}`, { access: 'viewer' })
      .expect(404);

    // No access hides it from the band, unless shared with them.
    await as(boss)
      .patch(`${url}/members`, { memberAccess: 'none' })
      .expect(200);
    expect(await roleOf(ben)).toBeNull();
    expect(await listed(ben)).toBe(false);
    expect(await roleOf(ann)).toBe('editor');
    await as(boss)
      .post(`${url}/shares`, { email: ben.email, role: 'viewer' })
      .expect(201);
    expect(await roleOf(ben)).toBe('viewer');
    expect(await listed(ben)).toBe(true);

    // Back to the default: Ann loses access too.
    await as(boss)
      .put(`${url}/members/${ann.id}`, { access: null })
      .expect(200);
    expect(await roleOf(ann)).toBeNull();

    // Conducting is for those who can edit.
    await as(boss)
      .patch(`${url}/members`, { memberAccess: 'viewer' })
      .expect(200);
    await as(boss)
      .put(`${url}/members/${ann.id}`, { access: 'editor' })
      .expect(200);
    await as(boss).put(`${url}/live/sync`, {}).expect(200);
    const conductors = (
      await as(boss).get(`${url}/live/sync/conductors`).expect(200)
    ).body as { id: string }[];
    expect(conductors.map((c) => c.id).sort()).toEqual(
      [boss.id, ann.id].sort(),
    );

    // Personal setlists have an owner, not members.
    const solo = (
      await as(boss)
        .post('/setlists', { name: 'Solo', eventDate: '2099-01-01' })
        .expect(201)
    ).body as { id: string };
    const soloPeople = (
      await as(boss).get(`/setlists/${solo.id}/members`).expect(200)
    ).body;
    expect(soloPeople).toMatchObject({
      owner: { id: boss.id },
      band: null,
      members: [],
    });
    await as(boss)
      .patch(`/setlists/${solo.id}/members`, { memberAccess: 'viewer' })
      .expect(400);
  });

  describe('bands', () => {
    let owner: Agent;
    let admin: Agent;
    let member: Agent;
    let bandId: string;

    beforeAll(async () => {
      [owner, admin, member] = await Promise.all([
        signUp('Owner'),
        signUp('Admin'),
        signUp('Member'),
      ]);
      const res = await as(owner)
        .post('/bands', { name: 'The Lanterns' })
        .expect(201);
      bandId = res.body.id;
      expect(res.body.myRole).toBe('owner');
    });

    it('adds members by email and lists them, owner first', async () => {
      await as(owner)
        .post(`/bands/${bandId}/members`, { email: admin.email, role: 'admin' })
        .expect(201);
      const res = await as(admin)
        .post(`/bands/${bandId}/members`, { email: member.email.toUpperCase() })
        .expect(201);
      expect(res.body.members.map((m: { role: string }) => m.role)).toEqual([
        'owner',
        'admin',
        'member',
      ]);
      expect((await as(member).get('/bands').expect(200)).body).toMatchObject([
        { id: bandId, myRole: 'member', memberCount: 3 },
      ]);
    });

    it('enforces band roles', async () => {
      await as(owner)
        .post(`/bands/${bandId}/members`, { email: member.email })
        .expect(409);
      await as(owner)
        .post(`/bands/${bandId}/members`, { email: 'nobody@test.local' })
        .expect(404);
      // members can't manage; admins can't make admins or touch the owner
      await as(member)
        .patch(`/bands/${bandId}`, { name: 'Mine now' })
        .expect(403);
      await as(admin)
        .patch(`/bands/${bandId}/members/${member.id}`, { role: 'admin' })
        .expect(403);
      await as(admin)
        .delete(`/bands/${bandId}/members/${owner.id}`)
        .expect(403);
      await as(admin).delete(`/bands/${bandId}`).expect(403);
      await as(owner)
        .delete(`/bands/${bandId}/members/${owner.id}`)
        .expect(400);
      // strangers get 404, not 403
      const stranger = await signUp('Stranger');
      await as(stranger).get(`/bands/${bandId}`).expect(404);
    });

    it('keeps a theme on the band, any by default', async () => {
      const created = await as(owner)
        .post('/bands', { name: 'Hymn Singers', theme: 'christian' })
        .expect(201);
      expect(created.body.theme).toBe('christian');
      expect(
        (await as(owner).get('/bands').expect(200)).body.find(
          (b: { id: string }) => b.id === created.body.id,
        ).theme,
      ).toBe('christian');
      await as(owner)
        .post('/bands', { name: 'Bad', theme: 'jazz' })
        .expect(400);

      // A band made without one covers any theme.
      expect((await as(owner).get(`/bands/${bandId}`)).body.theme).toBe('any');

      // Changing the theme keeps the name, and the other way round.
      const themed = await as(owner)
        .patch(`/bands/${bandId}`, { theme: 'folk' })
        .expect(200);
      expect(themed.body).toMatchObject({
        name: 'The Lanterns',
        theme: 'folk',
      });
      const renamed = await as(owner)
        .patch(`/bands/${bandId}`, { name: 'The Lanterns' })
        .expect(200);
      expect(renamed.body.theme).toBe('folk');
      await as(owner).patch(`/bands/${bandId}`, {}).expect(400);
      await as(member).patch(`/bands/${bandId}`, { theme: 'any' }).expect(403);
    });

    it('lets a member leave', async () => {
      const temp = await signUp('Temp');
      await as(owner)
        .post(`/bands/${bandId}/members`, { email: temp.email })
        .expect(201);
      await as(temp).delete(`/bands/${bandId}/members/${temp.id}`).expect(204);
      expect((await as(temp).get('/bands').expect(200)).body).toEqual([]);
    });
  });

  describe('songs', () => {
    let alice: Agent;
    let bob: Agent;

    beforeAll(async () => {
      [alice, bob] = await Promise.all([signUp('Alice'), signUp('Bob')]);
    });

    it('keeps personal libraries private and validates fields', async () => {
      const song = (
        await as(alice)
          .post('/songs', {
            title: 'Midnight Drive',
            key: 'F#m',
            bpm: 118,
            timeSignature: '4/4',
            tags: ['opener', 'opener'],
          })
          .expect(201)
      ).body;
      expect(song).toMatchObject({
        ownerUserId: alice.id,
        bandId: null,
        tags: ['opener'],
      });
      await as(bob).get(`/songs/${song.id}`).expect(404);
      expect((await as(bob).get('/songs').expect(200)).body).toEqual([]);

      const bad = await as(alice)
        .post('/songs', { title: 'X', key: 'H', bpm: 1000 })
        .expect(400);
      expect(JSON.stringify(bad.body)).toMatch(/Key must look like/);
    });

    it('searches, archives, restores', async () => {
      await as(alice)
        .post('/songs', { title: 'Paper Moons', artist: 'The 100% Band' })
        .expect(201);
      expect(
        (await as(alice).get('/songs?q=moon').expect(200)).body,
      ).toHaveLength(1);
      expect(
        (await as(alice).get('/songs?q=100%25').expect(200)).body,
      ).toHaveLength(1);
      expect(
        (await as(alice).get('/songs?q=%25').expect(200)).body,
      ).toHaveLength(1);

      const [song] = (await as(alice).get('/songs?q=paper').expect(200)).body;
      await as(alice)
        .patch(`/songs/${song.id}`, { archived: true, artist: null })
        .expect(200);
      expect((await as(alice).get('/songs?q=paper').expect(200)).body).toEqual(
        [],
      );
      const [archived] = (
        await as(alice).get('/songs?q=paper&archived=archived').expect(200)
      ).body;
      expect(archived.artist).toBeNull();
      await as(alice)
        .patch(`/songs/${song.id}`, { archived: false })
        .expect(200);
      expect(
        (await as(alice).get('/songs?q=paper').expect(200)).body,
      ).toHaveLength(1);
    });

    it('refuses band songs from non-members', async () => {
      const band = (
        await as(alice).post('/bands', { name: 'Alice Band' }).expect(201)
      ).body;
      await as(alice)
        .post('/songs', { bandId: band.id, title: 'Band tune' })
        .expect(201);
      await as(bob)
        .post('/songs', { bandId: band.id, title: 'Sneaky' })
        .expect(404);
      await as(bob).get(`/songs?bandId=${band.id}`).expect(404);
    });

    it('sets, copies and clears a theme, from a fixed list', async () => {
      const erin = await signUp('Erin');
      const song = (
        await as(erin)
          .post('/songs', { title: 'Hymn', theme: 'christian' })
          .expect(201)
      ).body;
      expect(song.theme).toBe('christian');
      await as(erin)
        .post('/songs', { title: 'Nope', theme: 'jazz' })
        .expect(400);

      const band = (
        await as(erin).post('/bands', { name: 'Erin Band' }).expect(201)
      ).body;
      const copy = (
        await as(erin)
          .post(`/songs/${song.id}/copy`, { bandId: band.id })
          .expect(201)
      ).body;
      expect(copy.theme).toBe('christian');

      const changed = (
        await as(erin).patch(`/songs/${song.id}`, { theme: 'love' }).expect(200)
      ).body;
      expect(changed.theme).toBe('love');
      const cleared = (
        await as(erin).patch(`/songs/${song.id}`, { theme: null }).expect(200)
      ).body;
      expect(cleared.theme).toBeNull();
    });

    it('pages through songs in title order with limit and offset', async () => {
      const dave = await signUp('Dave');
      // Two songs share a title: the order must still be stable across pages.
      for (const title of ['Echo', 'alpha', 'Delta', 'Bravo', 'Bravo']) {
        await as(dave).post('/songs', { title }).expect(201);
      }
      const page = async (offset: number) =>
        (
          await as(dave)
            .get(`/songs?library=all&limit=2&offset=${offset}`)
            .expect(200)
        ).body as { id: string; title: string }[];

      const pages = [await page(0), await page(2), await page(4)];
      expect(pages.map((p) => p.length)).toEqual([2, 2, 1]);
      const all = pages.flat();
      expect(all.map((s) => s.title)).toEqual([
        'alpha',
        'Bravo',
        'Bravo',
        'Delta',
        'Echo',
      ]);
      expect(new Set(all.map((s) => s.id)).size).toBe(5);
      expect(await page(6)).toEqual([]);

      // Without a limit, everything comes back.
      expect((await as(dave).get('/songs').expect(200)).body).toHaveLength(5);
      await as(dave).get('/songs?limit=0').expect(400);
      await as(dave).get('/songs?limit=101').expect(400);
    });

    it('lists personal and band songs together with library=all', async () => {
      const carol = await signUp('Carol');
      const band = (
        await as(carol).post('/bands', { name: 'Carol Band' }).expect(201)
      ).body;
      await as(carol).post('/songs', { title: 'Mine' }).expect(201);
      await as(carol)
        .post('/songs', { bandId: band.id, title: 'Ours' })
        .expect(201);
      // Someone else's songs, personal and in a band Carol isn't in, stay out.
      const other = (
        await as(bob).post('/bands', { name: 'Bob Band' }).expect(201)
      ).body;
      await as(bob).post('/songs', { title: 'Bob solo' }).expect(201);
      await as(bob)
        .post('/songs', { bandId: other.id, title: 'Bob band tune' })
        .expect(201);

      const all = (await as(carol).get('/songs?library=all').expect(200)).body;
      expect(all.map((s: { title: string }) => s.title)).toEqual([
        'Mine',
        'Ours',
      ]);
      // Without it, still just the personal library.
      expect(
        (await as(carol).get('/songs').expect(200)).body.map(
          (s: { title: string }) => s.title,
        ),
      ).toEqual(['Mine']);
      await as(carol).get(`/songs?library=all&bandId=${band.id}`).expect(400);
    });
  });

  describe('setlist access', () => {
    let owner: Agent; // band owner
    let member: Agent; // plain band member
    let editorGuest: Agent;
    let viewerGuest: Agent;
    let viaBand: Agent; // in a band the setlist is shared with
    let leaver: Agent; // was in that band, then left
    let stranger: Agent;
    let bandId: string;
    let guestBandId: string;
    let setlistId: string;
    let songId: string;

    beforeAll(async () => {
      [owner, member, editorGuest, viewerGuest, viaBand, leaver, stranger] =
        await Promise.all(
          [
            'Owner',
            'Member',
            'Editor',
            'Viewer',
            'ViaBand',
            'Leaver',
            'Stranger',
          ].map(signUp),
        );
      bandId = (
        await as(owner).post('/bands', { name: 'Headliners' }).expect(201)
      ).body.id;
      await as(owner)
        .post(`/bands/${bandId}/members`, { email: member.email })
        .expect(201);

      // a second band, which the setlist will be shared with as viewers
      guestBandId = (
        await as(viaBand).post('/bands', { name: 'Openers' }).expect(201)
      ).body.id;
      await as(viaBand)
        .post(`/bands/${guestBandId}/members`, { email: leaver.email })
        .expect(201);
      await as(viaBand)
        .post(`/bands/${guestBandId}/members`, { email: owner.email })
        .expect(201);

      songId = (
        await as(member)
          .post('/songs', {
            bandId,
            title: 'Anthem',
            durationSec: 200,
            key: 'C',
          })
          .expect(201)
      ).body.id;
      const setlist = (
        await as(member)
          .post('/setlists', {
            bandId,
            name: 'Friday',
            eventDate: '2027-01-15',
            targetDurationSec: 3600,
          })
          .expect(201)
      ).body;
      setlistId = setlist.id;
      expect(setlist.myRole).toBe('editor'); // a plain member edits band setlists

      await as(owner)
        .post(`/setlists/${setlistId}/shares`, {
          email: editorGuest.email,
          role: 'editor',
        })
        .expect(201);
      await as(owner)
        .post(`/setlists/${setlistId}/shares`, { email: viewerGuest.email })
        .expect(201);
      await as(owner)
        .post(`/setlists/${setlistId}/shares`, {
          bandId: guestBandId,
          role: 'viewer',
        })
        .expect(201);
      await as(member)
        .post(`/setlists/${setlistId}/items`, { type: 'song', songId })
        .expect(201);
    });

    const roleOf = async (who: Agent) => {
      const res = await as(who).get(`/setlists/${setlistId}`);
      return res.status === 200 ? res.body.myRole : res.status;
    };

    it('gives each person the right role', async () => {
      expect(await roleOf(owner)).toBe('owner'); // band owner (also viewer via Openers: strongest wins)
      expect(await roleOf(member)).toBe('editor');
      expect(await roleOf(editorGuest)).toBe('editor');
      expect(await roleOf(viewerGuest)).toBe('viewer');
      expect(await roleOf(viaBand)).toBe('viewer');
      expect(await roleOf(leaver)).toBe('viewer');
      expect(await roleOf(stranger)).toBe(404);
    });

    it('revokes band-share access when someone leaves that band', async () => {
      await as(leaver)
        .delete(`/bands/${guestBandId}/members/${leaver.id}`)
        .expect(204);
      expect(await roleOf(leaver)).toBe(404);
    });

    it('viewers read everything but change nothing', async () => {
      const res = await as(viewerGuest)
        .get(`/setlists/${setlistId}`)
        .expect(200);
      expect(res.body.items[0].song).toMatchObject({
        id: songId,
        title: 'Anthem',
      });
      await as(viewerGuest)
        .post(`/setlists/${setlistId}/items`, { type: 'note', title: 'Hi' })
        .expect(403);
      await as(viewerGuest)
        .patch(`/setlists/${setlistId}`, { name: 'Mine' })
        .expect(403);
      await as(viewerGuest)
        .patch(`/setlists/${setlistId}/items/${res.body.items[0].id}`, {
          liveStatus: 'played',
        })
        .expect(403);
      // ...and still can't browse the band's library
      await as(viewerGuest).get(`/songs?bandId=${bandId}`).expect(404);
      await as(viewerGuest).get(`/songs/${songId}`).expect(404);
    });

    it('editors edit items but not shares or deletion', async () => {
      await as(editorGuest)
        .post(`/setlists/${setlistId}/items`, {
          type: 'note',
          title: 'Tune up',
        })
        .expect(201);
      await as(editorGuest)
        .post(`/setlists/${setlistId}/shares`, { email: stranger.email })
        .expect(403);
      await as(editorGuest).delete(`/setlists/${setlistId}`).expect(403);
      await as(member).delete(`/setlists/${setlistId}`).expect(403);
    });

    it('lets editors (guests too) search the setlist library, not viewers', async () => {
      const found = (
        await as(editorGuest)
          .get(`/setlists/${setlistId}/library?q=anth`)
          .expect(200)
      ).body;
      expect(found).toEqual([
        expect.objectContaining({
          id: songId,
          title: 'Anthem',
          key: 'C',
          writers: [],
        }),
      ]);

      // Each song comes with its writers, and a writer's name finds it.
      const credited = (
        await as(owner)
          .post('/songs', {
            bandId,
            title: 'Credited Tune',
            writers: [{ name: 'Quillon Penwright' }],
          })
          .expect(201)
      ).body;
      const byWriter = (
        await as(editorGuest)
          .get(`/setlists/${setlistId}/library?q=penwright`)
          .expect(200)
      ).body;
      expect(byWriter).toEqual([
        expect.objectContaining({
          id: credited.id,
          writers: [expect.objectContaining({ name: 'Quillon Penwright' })],
        }),
      ]);
      expect(
        (
          await as(editorGuest)
            .get(`/setlists/${setlistId}/library?q=zzz`)
            .expect(200)
        ).body,
      ).toEqual([]);
      await as(viewerGuest).get(`/setlists/${setlistId}/library`).expect(403);
      await as(stranger).get(`/setlists/${setlistId}/library`).expect(404);
    });

    it('lists setlists by source', async () => {
      const pick = async (who: Agent) =>
        (await as(who).get('/setlists').expect(200)).body.map(
          (s: { id: string; source: string; myRole: string }) => ({
            id: s.id,
            source: s.source,
            myRole: s.myRole,
          }),
        );
      expect(await pick(member)).toEqual([
        { id: setlistId, source: 'band', myRole: 'editor' },
      ]);
      expect(await pick(editorGuest)).toEqual([
        { id: setlistId, source: 'shared', myRole: 'editor' },
      ]);
      expect(await pick(viaBand)).toEqual([
        { id: setlistId, source: 'shared', myRole: 'viewer' },
      ]);
      expect(await pick(stranger)).toEqual([]);
    });

    it('validates shares', async () => {
      await as(owner)
        .post(`/setlists/${setlistId}/shares`, { bandId, role: 'viewer' })
        .expect(400); // its own band
      await as(owner)
        .post(`/setlists/${setlistId}/shares`, { email: viewerGuest.email })
        .expect(409);
      await as(owner)
        .post(`/setlists/${setlistId}/shares`, {
          email: viewerGuest.email,
          bandId,
        })
        .expect(400);
      // sharing with a band you're not in
      const other = (
        await as(stranger).post('/bands', { name: 'Elsewhere' }).expect(201)
      ).body.id;
      await as(owner)
        .post(`/setlists/${setlistId}/shares`, { bandId: other })
        .expect(404);
    });

    it('owner changes and removes shares; a guest can leave', async () => {
      const shares = (
        await as(owner).get(`/setlists/${setlistId}/shares`).expect(200)
      ).body;
      const viewerShare = shares.find(
        (s: { user: { id: string } | null }) => s.user?.id === viewerGuest.id,
      );
      await as(owner)
        .patch(`/setlists/${setlistId}/shares/${viewerShare.id}`, {
          role: 'editor',
        })
        .expect(200);
      expect(await roleOf(viewerGuest)).toBe('editor');

      const editorShare = shares.find(
        (s: { user: { id: string } | null }) => s.user?.id === editorGuest.id,
      );
      await as(viewerGuest)
        .delete(`/setlists/${setlistId}/shares/${editorShare.id}`)
        .expect(404); // not theirs
      await as(viewerGuest)
        .delete(`/setlists/${setlistId}/shares/${viewerShare.id}`)
        .expect(204); // leave
      expect(await roleOf(viewerGuest)).toBe(404);
    });
  });

  describe('setlist items', () => {
    let me: Agent;
    let other: Agent;
    let setlistId: string;
    let songId: string;

    const get = async () =>
      (await as(me).get(`/setlists/${setlistId}`).expect(200)).body;
    const titles = async () =>
      (await get()).items.map(
        (i: { effective: { title: string }; type: string }) =>
          i.effective.title ?? i.type,
      );

    beforeAll(async () => {
      [me, other] = await Promise.all([signUp('Solo'), signUp('Other')]);
      songId = (
        await as(me)
          .post('/songs', {
            title: 'Opener',
            key: 'G',
            bpm: 120,
            durationSec: 180,
          })
          .expect(201)
      ).body.id;
      setlistId = (
        await as(me)
          .post('/setlists', { name: 'Solo night', eventDate: '2099-01-01' })
          .expect(201)
      ).body.id;
    });

    it('adds every item type, inserting at a position', async () => {
      await as(me)
        .post(`/setlists/${setlistId}/items`, {
          type: 'song',
          songId,
          key: 'A',
          transition: 'segue',
        })
        .expect(201);
      await as(me)
        .post(`/setlists/${setlistId}/items`, {
          type: 'song',
          title: 'Jam',
          durationSec: 300,
        })
        .expect(201);
      await as(me)
        .post(`/setlists/${setlistId}/items`, {
          type: 'set_divider',
          title: 'Set 1',
          position: 0,
        })
        .expect(201);
      await as(me)
        .post(`/setlists/${setlistId}/items`, {
          type: 'break',
          title: 'Break',
          durationSec: 600,
        })
        .expect(201);
      await as(me)
        .post(`/setlists/${setlistId}/items`, { type: 'encore' })
        .expect(201);
      const body = (
        await as(me)
          .post(`/setlists/${setlistId}/items`, {
            type: 'song',
            title: 'Closer',
          })
          .expect(201)
      ).body;

      expect(body.items.map((i: { position: number }) => i.position)).toEqual([
        0, 1, 2, 3, 4, 5,
      ]);
      expect(await titles()).toEqual([
        'Set 1',
        'Opener',
        'Jam',
        'Break',
        'encore',
        'Closer',
      ]);

      const opener = body.items[1];
      expect(opener.effective).toMatchObject({
        key: 'A',
        bpm: 120,
        durationSec: 180,
      }); // override + defaults
      expect(body.summary).toMatchObject({
        totalDurationSec: 180 + 300 + 600,
        songCount: 3,
        unknownCount: 1, // "Closer" has no duration
        sections: [
          { title: 'Set 1', durationSec: 1080, songCount: 2 },
          { title: 'Encore', durationSec: 0, songCount: 1, unknownCount: 1 },
        ],
      });
    });

    it('refuses invalid items', async () => {
      await as(me)
        .post(`/setlists/${setlistId}/items`, { type: 'song' })
        .expect(400);
      await as(me)
        .post(`/setlists/${setlistId}/items`, { type: 'break', songId })
        .expect(400);
      await as(me)
        .post(`/setlists/${setlistId}/items`, {
          type: 'note',
          title: 'x',
          bpm: 120,
        })
        .expect(400);
      // a song from someone else's library
      const theirs = (
        await as(other).post('/songs', { title: 'Not yours' }).expect(201)
      ).body.id;
      await as(me)
        .post(`/setlists/${setlistId}/items`, { type: 'song', songId: theirs })
        .expect(400);
    });

    it('reorders with the full id list only', async () => {
      const { items } = await get();
      const ids: string[] = items.map((i: { id: string }) => i.id);
      await as(me)
        .put(`/setlists/${setlistId}/items/order`, { itemIds: ids.slice(1) })
        .expect(400);
      await as(me)
        .put(`/setlists/${setlistId}/items/order`, {
          itemIds: [ids[0], ...ids.slice(0, -1)],
        })
        .expect(400);
      const reversed = [...ids].reverse();
      const body = (
        await as(me)
          .put(`/setlists/${setlistId}/items/order`, { itemIds: reversed })
          .expect(200)
      ).body;
      expect(body.items.map((i: { id: string }) => i.id)).toEqual(reversed);
      await as(me)
        .put(`/setlists/${setlistId}/items/order`, { itemIds: ids })
        .expect(200);
    });

    it('marks played and resets live mode', async () => {
      const { items } = await get();
      const song = items[1];
      const played = (
        await as(me)
          .patch(`/setlists/${setlistId}/items/${song.id}`, {
            liveStatus: 'played',
          })
          .expect(200)
      ).body;
      expect(played.items[1].playedAt).not.toBeNull();
      const reset = (
        await as(me).post(`/setlists/${setlistId}/live/reset`).expect(200)
      ).body;
      expect(reset.items[1]).toMatchObject({
        liveStatus: 'planned',
        playedAt: null,
      });
    });

    it('removes an item and closes the gap', async () => {
      const { items } = await get();
      const body = (
        await as(me)
          .delete(`/setlists/${setlistId}/items/${items[2].id}`)
          .expect(200)
      ).body;
      expect(body.items.map((i: { position: number }) => i.position)).toEqual([
        0, 1, 2, 3, 4,
      ]);
    });

    it('a used song cannot be deleted, only archived', async () => {
      await as(me).delete(`/songs/${songId}`).expect(409);
      await as(me).patch(`/songs/${songId}`, { archived: true }).expect(200);
      const { items } = await get();
      expect(items[1].song.archivedAt).not.toBeNull(); // still in the setlist
      await as(me)
        .post(`/setlists/${setlistId}/items`, { type: 'song', songId })
        .expect(400); // can't add archived
    });

    it('duplicates as a draft without shares or live progress', async () => {
      await as(me)
        .post(`/setlists/${setlistId}/shares`, { email: other.email })
        .expect(201);
      const { items } = await get();
      await as(me)
        .patch(`/setlists/${setlistId}/items/${items[1].id}`, {
          liveStatus: 'skipped',
        })
        .expect(200);
      await as(me)
        .patch(`/setlists/${setlistId}`, { status: 'performed' })
        .expect(200);

      const copy = (
        await as(me)
          .post(`/setlists/${setlistId}/duplicate`, { eventDate: '2099-02-01' })
          .expect(201)
      ).body;
      expect(copy).toMatchObject({
        name: 'Solo night (copy)',
        status: 'draft',
        ownerUserId: me.id,
      });
      expect(copy.items).toHaveLength(items.length);
      expect(
        copy.items.every(
          (i: { liveStatus: string }) => i.liveStatus === 'planned',
        ),
      ).toBe(true);
      expect(
        (await as(me).get(`/setlists/${copy.id}/shares`).expect(200)).body,
      ).toEqual([]);
      await as(other).get(`/setlists/${copy.id}`).expect(404);
    });

    it('duplicates for another date, under another name', async () => {
      const url = `/setlists/${setlistId}/duplicate`;
      const copy = (
        await as(me)
          .post(url, { name: 'Next show', eventDate: '2099-03-01' })
          .expect(201)
      ).body;
      expect(copy).toMatchObject({
        name: 'Next show',
        eventDate: '2099-03-01',
        status: 'draft',
      });
      await as(me).post(url, { eventDate: 'tomorrow' }).expect(400);
      await as(me).delete(`/setlists/${copy.id}`).expect(204);
    });

    it('deletes the setlist', async () => {
      await as(other).delete(`/setlists/${setlistId}`).expect(403); // viewer
      await as(me).delete(`/setlists/${setlistId}`).expect(204);
      await as(me).get(`/setlists/${setlistId}`).expect(404);
      await as(me).delete(`/songs/${songId}`).expect(409); // still used by the copy
    });
  });
});
