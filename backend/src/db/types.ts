import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { oauthAccounts, relations, sessions, users } from './schema.js';

/** The injected database: `@InjectDrizzle() private readonly db: Database`. */
export type Database = NodePgDatabase<typeof relations>;

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type OAuthAccount = typeof oauthAccounts.$inferSelect;
export type NewOAuthAccount = typeof oauthAccounts.$inferInsert;

export type Session = typeof sessions.$inferSelect;
