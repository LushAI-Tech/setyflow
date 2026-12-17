import {
  AuthenticationStorage,
  type EmailTokenRecord,
  type EmailTokenStore,
} from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { createTestDb } from '../../test/support/test-db.js';
import { users } from '../db/schema.js';
import { DrizzleEmailTokenStore } from './drizzle-email-token.store.js';

const MAX_PENDING = 3;

/** The contract's users (`user-<uuid>`) don't exist; our table has a foreign key to them. */
async function create(): Promise<{ emailTokens: EmailTokenStore }> {
  const { db, close } = await createTestDb();
  closers.push(close);
  const store = new DrizzleEmailTokenStore(db, new AuthenticationStorage());
  store.maxPending = MAX_PENDING;
  const toDb = (id: string) => id.replace(/^user-/, '');
  return {
    emailTokens: {
      async saveEmailToken(record: EmailTokenRecord) {
        const id = toDb(record.userId);
        await db
          .insert(users)
          .values({ id, email: `${id}@test.local`, displayName: 'Test' })
          .onConflictDoNothing();
        await store.saveEmailToken({ ...record, userId: id });
      },
      async consumeEmailToken(id, purpose) {
        const r = await store.consumeEmailToken(id, purpose);
        return r && { ...r, userId: `user-${r.userId}` };
      },
      deleteUserEmailTokens: (userId, purpose) =>
        store.deleteUserEmailTokens(toDb(userId), purpose),
    },
  };
}
const closers: (() => Promise<void>)[] = [];

describe('DrizzleEmailTokenStore', () => {
  afterEach(async () => {
    await Promise.all(closers.splice(0).map((close) => close()));
  });

  const cases = authenticationStoreContract(create, {
    contracts: ['emailTokens'],
    concurrent: true,
    maxPending: MAX_PENDING,
  });
  it.each(cases)('$name', (c) => c.run());
});
