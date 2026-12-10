import type { SessionRecord, SessionStore } from '@nestjs/authentication';
import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { eq } from 'drizzle-orm';
import { users } from '../db/schema.js';
import type { Database } from '../db/types.js';
import { createTestDb } from '../../test/support/test-db.js';
import { DrizzleSessionStore } from './drizzle-session.store.js';

/**
 * The contract uses ids like `user-<uuid>` for users that don't exist. Our
 * sessions table has a real foreign key to users(id uuid), so this adapter
 * maps those ids to uuids and creates the user rows on demand. The store's
 * own queries run unchanged.
 */
function withContractUsers(store: SessionStore, db: Database): SessionStore {
  const toDb = (userId: string) => userId.replace(/^user-/, '');
  const fromDb = (r: SessionRecord): SessionRecord => ({
    ...r,
    userId: `user-${r.userId}`,
  });
  const ensureUser = (id: string) =>
    db
      .insert(users)
      .values({ id, email: `${id}@test.local`, displayName: 'Test' })
      .onConflictDoNothing();

  return {
    async getSession(id) {
      const r = await store.getSession(id);
      return r && fromDb(r);
    },
    async createSession(record) {
      await ensureUser(toDb(record.userId));
      await store.createSession({ ...record, userId: toDb(record.userId) });
    },
    touchSession: (id, at) => store.touchSession(id, at),
    deleteSession: (id) => store.deleteSession(id),
    async listUserSessions(userId) {
      return (await store.listUserSessions(toDb(userId))).map(fromDb);
    },
    deleteUserSessions: (userId) => store.deleteUserSessions(toDb(userId)),
  };
}

describe('DrizzleSessionStore', () => {
  let db: Database;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
  });
  afterAll(() => close());

  describe('meets the @nestjs/authentication session store contract', () => {
    const cases = authenticationStoreContract(
      () => {
        const store = new DrizzleSessionStore(db, new AuthenticationStorage());
        return { sessions: withContractUsers(store, db) };
      },
      { contracts: ['sessions'], concurrent: true },
    );
    for (const c of cases) it(c.name, () => c.run());
  });

  it('joins the user (without the password hash) for the cookie provider', async () => {
    const store = new DrizzleSessionStore(db, new AuthenticationStorage());
    const [user] = await db
      .insert(users)
      .values({
        email: 'join@test.local',
        displayName: 'Join',
        passwordHash: 'secret-hash',
      })
      .returning();
    const now = new Date();
    await store.createSession({
      id: 'join-session',
      userId: user.id,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      lastActiveAt: now,
    });

    const session = await store.getSession('join-session');
    expect(session?.extra?.user).toMatchObject({
      id: user.id,
      email: 'join@test.local',
    });
    expect(session?.extra?.user).not.toHaveProperty('passwordHash');
  });

  it('deleting a user deletes their sessions', async () => {
    const store = new DrizzleSessionStore(db, new AuthenticationStorage());
    const [user] = await db
      .insert(users)
      .values({ email: 'gone@test.local', displayName: 'Gone' })
      .returning();
    const now = new Date();
    await store.createSession({
      id: 'gone-session',
      userId: user.id,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      lastActiveAt: now,
    });
    await db.delete(users).where(eq(users.id, user.id));
    expect(await store.getSession('gone-session')).toBeUndefined();
  });
});
