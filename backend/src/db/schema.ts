import { defineRelations, sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/** External identity providers a user can sign in with. Add values via a migration. */
export const authProvider = pgEnum('auth_provider', ['google']);

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** One row per person. Sign-in methods hang off it (password here, OAuth in `oauth_accounts`). */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Stored lowercased and trimmed by the app; uniqueness is case-insensitive regardless. */
    email: text('email').notNull(),
    emailVerifiedAt: timestamptz('email_verified_at'),
    /** scrypt hash from `PasswordHasher` (@nestjs/authentication). Null for OAuth-only users. */
    passwordHash: text('password_hash'),
    displayName: varchar('display_name', { length: 100 }).notNull(),
    avatarUrl: text('avatar_url'),
    lastLoginAt: timestamptz('last_login_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex('users_email_unique').on(sql`lower(${t.email})`)],
);

/** Links a user to an external identity, e.g. their Google account. */
export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: authProvider('provider').notNull(),
    /** The provider's stable user id (Google's `sub` claim), never the email. */
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('oauth_accounts_provider_account_unique').on(
      t.provider,
      t.providerAccountId,
    ),
    index('oauth_accounts_user_id_idx').on(t.userId),
  ],
);

export const mfaState = pgEnum('mfa_state', ['pending', 'verified']);

/**
 * Browser sign-in sessions, written by @nestjs/authentication's SessionService
 * through `DrizzleSessionStore`. `id` is the SHA-256 of the cookie token; the
 * token itself is never stored.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamptz('created_at').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    lastActiveAt: timestamptz('last_active_at').notNull(),
    mfa: mfaState('mfa'),
    /** User agent / IP captured at sign-in, for a future "your sessions" page. */
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (t) => [
    index('sessions_user_id_idx').on(t.userId),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ],
);

export const relations = defineRelations({ users, oauthAccounts, sessions }, (r) => ({
  users: {
    oauthAccounts: r.many.oauthAccounts(),
    sessions: r.many.sessions(),
  },
  sessions: {
    user: r.one.users({
      from: r.sessions.userId,
      to: r.users.id,
      optional: false,
    }),
  },
  oauthAccounts: {
    user: r.one.users({
      from: r.oauthAccounts.userId,
      to: r.users.id,
      optional: false,
    }),
  },
}));
