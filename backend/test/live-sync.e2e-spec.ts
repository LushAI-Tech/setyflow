import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { LiveSyncHub } from '../src/setlists/live-sync.hub.js';
import { createTestDb } from './support/test-db.js';

type Agent = { id: string; email: string; cookie: string };
type SyncState = {
  active: boolean;
  conductor: { id: string; displayName: string } | null;
  conductorPresent: boolean;
  currentItemId: string | null;
};

describe('Live sync to conductor (e2e)', () => {
  let app: INestApplication<App>;
  let closeDb: () => Promise<void>;
  let baseUrl: string;
  let n = 0;
  const openStreams = new Set<AbortController>();

  let owner: Agent; // band owner: owns the setlist
  let member: Agent; // band member: can edit
  let viewer: Agent; // shared as viewer
  let setlistId: string;
  let firstItem: string;
  let secondItem: string;

  beforeAll(async () => {
    const { db, close } = await createTestDb();
    closeDb = close;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    // Listening for real: the event stream is read with fetch.
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();

    [owner, member, viewer] = [
      await signUp('Owner'),
      await signUp('Member'),
      await signUp('Viewer'),
    ];
    const band = (
      await as(owner).post('/bands', { name: 'Sync Band' }).expect(201)
    ).body;
    await as(owner)
      .post(`/bands/${band.id}/members`, { email: member.email })
      .expect(201);
    setlistId = (
      await as(owner)
        .post('/setlists', {
          name: 'Sync Show',
          eventDate: '2099-01-01',
          bandId: band.id,
        })
        .expect(201)
    ).body.id;
    // Adding an item answers with the whole setlist.
    await as(owner)
      .post(`/setlists/${setlistId}/items`, { type: 'song', title: 'One' })
      .expect(201);
    const { items } = (
      await as(owner)
        .post(`/setlists/${setlistId}/items`, { type: 'song', title: 'Two' })
        .expect(201)
    ).body as { items: { id: string }[] };
    [firstItem, secondItem] = items.map((i) => i.id);
    await as(owner)
      .post(`/setlists/${setlistId}/shares`, {
        email: viewer.email,
        role: 'viewer',
      })
      .expect(201);
  });

  afterAll(async () => {
    // Streams left open by a failed test would keep the app from closing.
    openStreams.forEach((abort) => abort.abort());
    await app.close();
    await closeDb();
  });

  const server = () => app.getHttpServer();

  async function signUp(name: string): Promise<Agent> {
    const email = `${name.toLowerCase()}${++n}@sync.test`;
    const res = await request(server())
      .post('/auth/sign-up')
      .send({ email, password: 'correct horse battery', displayName: name })
      .expect(201);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.includes('sid='))!
      .split(';')[0];
    return { id: res.body.id, email, cookie };
  }

  const as = (who: Agent) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', who.cookie),
    post: (url: string, body: object = {}) =>
      request(server()).post(url).set('Cookie', who.cookie).send(body),
    put: (url: string, body: object = {}) =>
      request(server()).put(url).set('Cookie', who.cookie).send(body),
    patch: (url: string, body: object = {}) =>
      request(server()).patch(url).set('Cookie', who.cookie).send(body),
    delete: (url: string) =>
      request(server()).delete(url).set('Cookie', who.cookie),
  });

  const sync = `/setlists/${'{id}'}/live/sync`;
  const url = (path = '') => sync.replace('{id}', setlistId) + path;

  /** Opens the event stream as `who`; `next()` resolves with the next `sync` event. */
  async function openStream(who: Agent) {
    const abort = new AbortController();
    openStreams.add(abort);
    const res = await fetch(`${baseUrl}${url('/events')}`, {
      headers: { Cookie: who.cookie, Accept: 'text/event-stream' },
      signal: abort.signal,
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let ended = false;
    const events: SyncState[] = [];
    let itemEvents = 0;
    const waiters: (() => void)[] = [];
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let cut: number;
          while ((cut = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            const type = /^event: (.*)$/m.exec(block)?.[1];
            const data = /^data: (.*)$/m.exec(block)?.[1];
            if (type === 'sync' && data) events.push(JSON.parse(data));
            if (type === 'items') itemEvents++;
          }
          waiters.splice(0).forEach((w) => w());
        }
      } catch {
        // Aborted.
      }
      ended = true;
      waiters.splice(0).forEach((w) => w());
    })();
    let read = 0;
    return {
      status: res.status,
      async next(): Promise<SyncState> {
        const deadline = Date.now() + 3000;
        while (events.length <= read) {
          if (ended) throw new Error('stream ended');
          if (Date.now() > deadline) throw new Error('no event in time');
          await new Promise<void>((resolve) => {
            waiters.push(resolve);
            setTimeout(resolve, 100);
          });
        }
        return events[read++];
      },
      /** Resolves once an `items` event has arrived (they're counted, not read in turn). */
      async itemsChanged(): Promise<void> {
        const deadline = Date.now() + 3000;
        while (itemEvents === 0) {
          if (Date.now() > deadline) throw new Error('no items event in time');
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      },
      /** Resolves once the server has ended the stream. */
      async ended(): Promise<void> {
        const deadline = Date.now() + 3000;
        while (!ended) {
          if (Date.now() > deadline) throw new Error('stream still open');
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      },
      close: () => {
        abort.abort();
        openStreams.delete(abort);
      },
    };
  }

  it('is off until the owner turns it on, and only owners can', async () => {
    expect((await as(viewer).get(url()).expect(200)).body).toMatchObject({
      active: false,
      conductor: null,
    });
    await as(member).put(url()).expect(403);
    await as(viewer).put(url()).expect(403);

    const on = (await as(owner).put(url()).expect(200)).body;
    expect(on).toMatchObject({
      active: true,
      conductor: { id: owner.id, displayName: 'Owner' },
      currentItemId: null,
    });
  });

  it('lets only the conductor move everyone, to items of this setlist', async () => {
    await as(member).put(url('/position'), { itemId: firstItem }).expect(403);
    const moved = (
      await as(owner).put(url('/position'), { itemId: firstItem }).expect(200)
    ).body;
    expect(moved.currentItemId).toBe(firstItem);
    await as(owner)
      .put(url('/position'), { itemId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });

  it('hands conducting to editors only, keeping the position', async () => {
    const people = (await as(owner).get(url('/conductors')).expect(200)).body;
    expect(people.map((p: { id: string }) => p.id).sort()).toEqual(
      [owner.id, member.id].sort(),
    );
    await as(member).get(url('/conductors')).expect(403);

    await as(owner).put(url(), { conductorUserId: viewer.id }).expect(400);
    const handed = (
      await as(owner).put(url(), { conductorUserId: member.id }).expect(200)
    ).body;
    expect(handed).toMatchObject({
      conductor: { id: member.id },
      currentItemId: firstItem,
    });
    // Now the member drives, and the owner doesn't.
    await as(member).put(url('/position'), { itemId: secondItem }).expect(200);
    await as(owner).put(url('/position'), { itemId: firstItem }).expect(403);
    // The owner takes it back.
    await as(owner).put(url()).expect(200);
  });

  it('streams the state at once, then each change, to followers', async () => {
    const stream = await openStream(viewer);
    expect(stream.status).toBe(200);
    expect(await stream.next()).toMatchObject({
      active: true,
      conductor: { id: owner.id },
      currentItemId: secondItem,
    });

    await as(owner).put(url('/position'), { itemId: firstItem }).expect(200);
    expect((await stream.next()).currentItemId).toBe(firstItem);

    await as(owner).delete(url()).expect(204);
    expect(await stream.next()).toMatchObject({ active: false });
    stream.close();
  });

  it('tells open live views when an item changes, such as its key', async () => {
    const stream = await openStream(viewer);
    await stream.next(); // the current state
    await as(viewer)
      .patch(`/setlists/${setlistId}/items/${firstItem}`, { key: 'A' })
      .expect(403);
    const changed = await as(owner)
      .patch(`/setlists/${setlistId}/items/${firstItem}`, { key: 'A' })
      .expect(200);
    expect(
      changed.body.items.find((i: { id: string }) => i.id === firstItem)
        .effective.key,
    ).toBe('A');
    await stream.itemsChanged();
    stream.close();
  });

  it('ends the stream of someone whose access is removed', async () => {
    await as(owner).put(url()).expect(200);
    const stream = await openStream(viewer);
    await stream.next();

    const shares = (await as(owner).get(`/setlists/${setlistId}/shares`))
      .body as { id: string; user?: { id: string } | null; userId?: string }[];
    const share = shares.find(
      (s) => s.userId === viewer.id || s.user?.id === viewer.id,
    )!;
    await as(owner)
      .delete(`/setlists/${setlistId}/shares/${share.id}`)
      .expect(204);
    // The next change isn't sent to them: the stream ends instead.
    await as(owner).put(url('/position'), { itemId: secondItem }).expect(200);
    await stream.ended();
    stream.close();
  });

  it('streams sync to a public link by position, and ends when the link changes', async () => {
    const { publicToken } = (
      await as(owner).put(`/setlists/${setlistId}/public-link`, {}).expect(200)
    ).body as { publicToken: string };
    await as(owner).put(url()).expect(200);
    await as(owner).put(url('/position'), { itemId: secondItem }).expect(200);

    // Conducting means having live view open.
    app.get(LiveSyncHub).graceMs = 50;
    let conductor = await openStream(owner);

    // No session: anyone with the link.
    const abort = new AbortController();
    openStreams.add(abort);
    const res = await fetch(
      `${baseUrl}/public/setlists/${publicToken}/live/events`,
      {
        headers: { Accept: 'text/event-stream' },
        signal: abort.signal,
      },
    );
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    /** The next event that isn't a heartbeat, or 'end' once the server closes it. */
    async function next(): Promise<{ type: string; data: string } | 'end'> {
      for (;;) {
        const cut = buffer.indexOf('\n\n');
        if (cut >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const type = /^event: (.*)$/m.exec(block)?.[1] ?? '';
          if (type === 'ping') continue;
          return { type, data: /^data: (.*)$/m.exec(block)?.[1] ?? '' };
        }
        const { value, done } = await reader.read();
        if (done) return 'end';
        buffer += decoder.decode(value, { stream: true });
      }
    }

    const first = await next();
    expect(first).toMatchObject({ type: 'sync' });
    const state = JSON.parse((first as { data: string }).data);
    // The second item, by position; never an id or the conductor's name.
    expect(state).toEqual({ active: true, currentIndex: 1 });

    await as(owner).put(url('/position'), { itemId: firstItem }).expect(200);
    const moved = await next();
    expect(JSON.parse((moved as { data: string }).data)).toEqual({
      active: true,
      currentIndex: 0,
    });

    await as(owner)
      .patch(`/setlists/${setlistId}/items/${firstItem}`, { key: 'B' })
      .expect(200);
    expect(await next()).toMatchObject({ type: 'items' });

    // The conductor closes live view with sync still on: nobody to follow,
    // until they're back.
    conductor.close();
    expect(JSON.parse(((await next()) as { data: string }).data)).toEqual({
      active: false,
      currentIndex: null,
    });
    // Their old position is forgotten, so nobody jumps back to it.
    conductor = await openStream(owner);
    expect(JSON.parse(((await next()) as { data: string }).data)).toEqual({
      active: true,
      currentIndex: null,
    });
    conductor.close();
    expect(await next()).toMatchObject({ type: 'sync' });

    // A new link retires this one: its stream ends.
    await as(owner).put(`/setlists/${setlistId}/public-link`, {}).expect(200);
    expect(await next()).toBe('end');
    openStreams.delete(abort);
    await request(server())
      .get(`/public/setlists/${publicToken}/live/events`)
      .expect(404);
  });

  it('tells followers when the conductor leaves live view and comes back', async () => {
    // The viewer's access was removed above.
    const listener = await signUp('Follower');
    await as(owner)
      .post(`/setlists/${setlistId}/shares`, {
        email: listener.email,
        role: 'viewer',
      })
      .expect(201);
    app.get(LiveSyncHub).graceMs = 50;
    const conductor = await openStream(owner);
    await as(owner).put(url()).expect(200);
    await as(owner).put(url('/position'), { itemId: secondItem }).expect(200);
    const follower = await openStream(listener);
    expect(await follower.next()).toMatchObject({
      conductorPresent: true,
      currentItemId: secondItem,
    });

    conductor.close();
    // Sync itself stays on.
    expect(await follower.next()).toMatchObject({
      active: true,
      conductorPresent: false,
      currentItemId: null,
    });

    const back = await openStream(owner);
    expect(await follower.next()).toMatchObject({
      conductorPresent: true,
      currentItemId: null,
    });

    // A reload, within the grace time, keeps the place.
    app.get(LiveSyncHub).graceMs = 60_000;
    await as(owner).put(url('/position'), { itemId: secondItem }).expect(200);
    expect((await follower.next()).currentItemId).toBe(secondItem);
    back.close();
    const reloaded = await openStream(owner);
    expect(await reloaded.next()).toMatchObject({
      conductorPresent: true,
      currentItemId: secondItem,
    });
    reloaded.close();
    follower.close();
  });

  it('refuses the stream to strangers, and forgets closed channels', async () => {
    const stranger = await signUp('Stranger');
    const res = await fetch(`${baseUrl}${url('/events')}`, {
      headers: { Cookie: stranger.cookie },
    });
    expect(res.status).toBe(404);
    await res.body?.cancel();

    // Every stream above is closed: no channel is kept.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(app.get(LiveSyncHub).openChannels).toBe(0);
  });
});
