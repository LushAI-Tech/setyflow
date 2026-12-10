import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { relations } from '../../src/db/schema.js';
import type { Database } from '../../src/db/types.js';

const migrationsFolder = new URL(
  '../../drizzle',
  import.meta.url,
).pathname.replace(/^\/([A-Za-z]:)/, '$1');

/**
 * A fresh in-memory Postgres (PGlite) with the real migrations applied.
 * Typed as the app's `Database`: the query builder API is the same across drivers.
 */
export async function createTestDb(): Promise<{
  db: Database;
  close: () => Promise<void>;
}> {
  const client = new PGlite();
  const db = drizzle({ client, relations });
  await migrate(db, { migrationsFolder });
  return { db: db as unknown as Database, close: () => client.close() };
}
