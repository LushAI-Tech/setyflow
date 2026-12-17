import { type AnyColumn, defineRelations, type SQL, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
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
    /** Storage key of an uploaded avatar, for deleting it when it's replaced. */
    avatarKey: text('avatar_key'),
    lastLoginAt: timestamptz('last_login_at'),
    /** Can curate the global song catalog. Granted only with `yarn admin:grant <email>`. */
    isAdmin: boolean('is_admin').notNull().default(false),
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

export const emailTokenPurpose = pgEnum('email_token_purpose', [
  'email-verification',
  'password-reset',
]);

/**
 * Links sent by email that are waiting to be opened, written by
 * @nestjs/authentication through `DrizzleEmailTokenStore`. `id` is the SHA-256
 * of the token; the token itself is only in the email.
 */
export const emailTokens = pgTable(
  'email_tokens',
  {
    id: text('id').primaryKey(),
    purpose: emailTokenPurpose('purpose').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The address it was sent to, and the only one it works for. */
    email: text('email').notNull(),
    /** Password resets only: a hash of the password hash it replaces. */
    fingerprint: text('fingerprint'),
    createdAt: timestamptz('created_at').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
  },
  (t) => [
    index('email_tokens_user_id_purpose_idx').on(t.userId, t.purpose),
    index('email_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

/* ------------------------------------------------------------------ */
/* Bands, songs and setlists                                           */
/* ------------------------------------------------------------------ */

export const bandRole = pgEnum('band_role', ['owner', 'admin', 'member']);
export const setlistStatus = pgEnum('setlist_status', [
  'draft',
  'ready',
  'performed',
]);
export const setlistRole = pgEnum('setlist_role', ['editor', 'viewer']);
/** What plain members of a band get on that band's setlist; `none` hides it from them. */
export const setlistMemberAccess = pgEnum('setlist_member_access', [
  'editor',
  'viewer',
  'none',
]);
export const setlistItemType = pgEnum('setlist_item_type', [
  'song',
  'break',
  'set_divider',
  'encore',
  'note',
]);
export const itemTransition = pgEnum('item_transition', [
  'stop',
  'segue',
  'pause',
]);
export const itemLiveStatus = pgEnum('item_live_status', [
  'planned',
  'played',
  'skipped',
]);
/** A song's theme. Adding one is a migration (`ALTER TYPE ... ADD VALUE`). */
export const songThemes = ['christian', 'love', 'patriot', 'folk'] as const;
export const songTheme = pgEnum('song_theme', songThemes);
/** A band's themes: every song theme, plus `any` for a band that covers several. */
export const bandThemes = [...songThemes, 'any'] as const;
export const bandTheme = pgEnum('band_theme', bandThemes);

/** `C`, `F#`, `Bb`, `Am`, `C#m`. */
export const MUSICAL_KEY_PATTERN = '^[A-G](#|b)?m?$';
/** `4/4`, `6/8`, `12/8`. */
export const TIME_SIGNATURE_PATTERN = '^[0-9]{1,2}/[0-9]{1,2}$';

/** Exactly one of two nullable columns is set (owner: band XOR person; grantee: user XOR band). */
const exactlyOne = (a: AnyColumn, b: AnyColumn): SQL =>
  sql`(${a} IS NULL) <> (${b} IS NULL)`;

/**
 * Range/format checks shared by songs (defaults) and setlist items (per-show
 * overrides). Null always passes: it means "not set" / "use the song default".
 */
function musicChecks(
  table: string,
  t: {
    key: AnyColumn;
    bpm: AnyColumn;
    durationSec: AnyColumn;
    capo: AnyColumn;
  },
) {
  return [
    check(
      `${table}_key_format`,
      sql`${t.key} ~ ${sql.raw(`'${MUSICAL_KEY_PATTERN}'`)}`,
    ),
    check(`${table}_bpm_range`, sql`${t.bpm} BETWEEN 20 AND 400`),
    check(`${table}_duration_nonnegative`, sql`${t.durationSec} >= 0`),
    check(`${table}_capo_range`, sql`${t.capo} BETWEEN 0 AND 12`),
  ];
}

export const bands = pgTable('bands', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 100 }).notNull(),
  /** What the band plays; `any` (the default) for a band that covers several themes. */
  theme: bandTheme('theme').notNull().default('any'),
  /** The uploaded cover image: where it's served, and its storage key (for deleting it). */
  coverImageUrl: text('cover_image_url'),
  coverImageKey: text('cover_image_key'),
  /**
   * The secret in the band's invite link; NULL while there isn't one. Whoever
   * has it can join. Regenerating it turns off the old link.
   */
  inviteToken: varchar('invite_token', { length: 64 }).unique(),
  createdBy: uuid('created_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
  updatedAt: timestamptz('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** Who belongs to a band. Owner/admin manage members; every member edits the band's songs and setlists. */
export const bandMembers = pgTable(
  'band_members',
  {
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: bandRole('role').notNull().default('member'),
    joinedAt: timestamptz('joined_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'band_members_pkey', columns: [t.bandId, t.userId] }),
    index('band_members_user_id_idx').on(t.userId),
  ],
);

/**
 * A song's defaults, in a band's library or a person's personal library.
 * Archived (never deleted) once used, so past setlists keep their songs.
 */
export const songs = pgTable(
  'songs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id').references(() => bands.id, { onDelete: 'cascade' }),
    ownerUserId: uuid('owner_user_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    title: varchar('title', { length: 200 }).notNull(),
    /** Original artist, for covers. */
    artist: varchar('artist', { length: 200 }),
    key: varchar('key', { length: 4 }),
    bpm: smallint('bpm'),
    timeSignature: varchar('time_signature', { length: 5 }),
    durationSec: integer('duration_sec'),
    capo: smallint('capo'),
    tuning: varchar('tuning', { length: 50 }),
    /** What the song is about, for picking songs that suit an event. */
    theme: songTheme('theme'),
    /** Lyrics and chords in ChordPro, written in `key`; the app transposes to the performed key. */
    chart: text('chart'),
    referenceUrl: text('reference_url'),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    notes: text('notes'),
    /** The catalog entry this song was added from, if any. Private to the library. */
    catalogSongId: uuid('catalog_song_id').references(
      (): AnyPgColumn => catalogSongs.id,
      { onDelete: 'set null' },
    ),
    archivedAt: timestamptz('archived_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('songs_one_owner', exactlyOne(t.bandId, t.ownerUserId)),
    ...musicChecks('songs', t),
    check(
      'songs_time_signature_format',
      sql`${t.timeSignature} ~ ${sql.raw(`'${TIME_SIGNATURE_PATTERN}'`)}`,
    ),
    index('songs_band_title_idx').on(t.bandId, sql`lower(${t.title})`),
    index('songs_owner_title_idx').on(t.ownerUserId, sql`lower(${t.title})`),
  ],
);

/** One show, owned by a band or by one person. */
export const setlists = pgTable(
  'setlists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id').references(() => bands.id, { onDelete: 'cascade' }),
    ownerUserId: uuid('owner_user_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    name: varchar('name', { length: 200 }).notNull(),
    /** `YYYY-MM-DD`; a calendar day, no time zone. */
    eventDate: date('event_date', { mode: 'string' }),
    venue: varchar('venue', { length: 200 }),
    targetDurationSec: integer('target_duration_sec'),
    status: setlistStatus('status').notNull().default('draft'),
    notes: text('notes'),
    /**
     * Band setlists: what the band's plain members may do, unless
     * `setlist_member_overrides` says otherwise for one of them. The band's
     * owners and admins always own its setlists.
     */
    memberAccess: setlistMemberAccess('member_access')
      .notNull()
      .default('editor'),
    /**
     * Secret of the read-only public link (`/s/<token>`); null when the setlist
     * isn't public. Regenerating it turns off the old link.
     */
    publicToken: varchar('public_token', { length: 64 }).unique(),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('setlists_one_owner', exactlyOne(t.bandId, t.ownerUserId)),
    check(
      'setlists_target_duration_nonnegative',
      sql`${t.targetDurationSec} >= 0`,
    ),
    index('setlists_band_id_idx').on(t.bandId),
    index('setlists_owner_user_id_idx').on(t.ownerUserId),
  ],
);

/**
 * Shares a setlist with one person or a whole band, as editor or viewer.
 * Band shares are live: whoever is in the band now has the role.
 * "Not shared with its own band" spans two tables, so the sharing service
 * enforces it.
 */
export const setlistShares = pgTable(
  'setlist_shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    setlistId: uuid('setlist_id')
      .notNull()
      .references(() => setlists.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    bandId: uuid('band_id').references(() => bands.id, { onDelete: 'cascade' }),
    role: setlistRole('role').notNull(),
    addedBy: uuid('added_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    addedAt: timestamptz('added_at').notNull().defaultNow(),
  },
  (t) => [
    check('setlist_shares_one_grantee', exactlyOne(t.userId, t.bandId)),
    // NULLs are distinct in Postgres, so each only bites for its own grantee kind.
    unique('setlist_shares_setlist_user_unique').on(t.setlistId, t.userId),
    unique('setlist_shares_setlist_band_unique').on(t.setlistId, t.bandId),
    index('setlist_shares_user_id_idx').on(t.userId),
    index('setlist_shares_band_id_idx').on(t.bandId),
  ],
);

/**
 * One band member's access to one of the band's setlists, in place of the
 * setlist's `member_access`. Ignored once they're no longer a plain member.
 */
export const setlistMemberOverrides = pgTable(
  'setlist_member_overrides',
  {
    setlistId: uuid('setlist_id')
      .notNull()
      .references(() => setlists.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    access: setlistMemberAccess('access').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.setlistId, t.userId] }),
    index('setlist_member_overrides_user_id_idx').on(t.userId),
  ],
);

/**
 * A row of a setlist: a song (from the library, or a one-off by title), a
 * break, a set divider, the encore marker, or a note. Musical fields
 * override the song's defaults for this show; null means "use the default".
 */
export const setlistItems = pgTable(
  'setlist_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    setlistId: uuid('setlist_id')
      .notNull()
      .references(() => setlists.id, { onDelete: 'cascade' }),
    /** 0-based order. Reordering rewrites positions in one transaction. */
    position: integer('position').notNull(),
    type: setlistItemType('type').notNull(),
    /**
     * A song used in a setlist can't be deleted (archive it instead). NO ACTION
     * rather than RESTRICT: it's checked at the end of the statement, so deleting
     * a whole band or user (which cascades to both songs and items) still works.
     */
    songId: uuid('song_id').references(() => songs.id, {
      onDelete: 'no action',
    }),
    /** Divider/break/note text ("Set 2"), or a one-off song not in the library. */
    title: varchar('title', { length: 200 }),
    key: varchar('key', { length: 4 }),
    bpm: smallint('bpm'),
    /** Also the length of a break. */
    durationSec: integer('duration_sec'),
    capo: smallint('capo'),
    tuning: varchar('tuning', { length: 50 }),
    leadVocal: varchar('lead_vocal', { length: 100 }),
    notes: text('notes'),
    transition: itemTransition('transition').notNull().default('stop'),
    liveStatus: itemLiveStatus('live_status').notNull().default('planned'),
    playedAt: timestamptz('played_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      'setlist_items_song_has_source',
      sql`${t.type} <> 'song' OR ${t.songId} IS NOT NULL OR ${t.title} IS NOT NULL`,
    ),
    check(
      'setlist_items_song_id_only_for_songs',
      sql`${t.type} = 'song' OR ${t.songId} IS NULL`,
    ),
    check('setlist_items_position_nonnegative', sql`${t.position} >= 0`),
    ...musicChecks('setlist_items', t),
    index('setlist_items_setlist_position_idx').on(t.setlistId, t.position),
    index('setlist_items_song_id_idx').on(t.songId),
  ],
);

/**
 * "Sync to conductor" in live mode: while a row exists, everyone in the
 * setlist's live view follows `conductorUserId` to `currentItemId`.
 */
export const setlistLiveSync = pgTable('setlist_live_sync', {
  setlistId: uuid('setlist_id')
    .primaryKey()
    .references(() => setlists.id, { onDelete: 'cascade' }),
  conductorUserId: uuid('conductor_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Null until the conductor moves, or when the item is deleted. */
  currentItemId: uuid('current_item_id').references(() => setlistItems.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamptz('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/* ------------------------------------------------------------------ */
/* Writers (authors / composers)                                       */
/* ------------------------------------------------------------------ */

/** What a writer wrote on a song. */
export const writerRole = pgEnum('writer_role', [
  'words_and_music',
  'words',
  'music',
]);

/**
 * One shared directory of song writers for every user, so a name is entered
 * once and reused. Names are unique ignoring case, except that a user's or
 * band's own entry (`ownEntry`) may share a name with another writer: two
 * people can. The API trims and collapses spaces before saving. Which library
 * songs credit a writer stays private to each library. Admins can add details
 * (photo, bio, years) from the catalog.
 */
export const writers = pgTable(
  'writers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 200 }).notNull(),
    /** Set by admins: a known author, told apart from names anyone typed in. */
    verified: boolean('verified').notNull().default(false),
    photoUrl: text('photo_url'),
    /** Storage key of the photo, for deleting it when it's replaced. */
    photoKey: text('photo_key'),
    bio: text('bio'),
    bornYear: smallint('born_year'),
    diedYear: smallint('died_year'),
    /** Where they're from, as free text ("Olney, England"). */
    origin: varchar('origin', { length: 200 }),
    websiteUrl: text('website_url'),
    /**
     * The user this writer is, for songs they composed themselves. Their profile
     * picture shows unless the writer has a photo of its own.
     */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    /** The band this writer is, for songs it composed. Its cover image shows likewise. */
    bandId: uuid('band_id').references(() => bands.id, {
      onDelete: 'set null',
    }),
    /**
     * Made for a user or band. Stays true when they're deleted, so their entry
     * can't then clash with another writer's name.
     */
    ownEntry: boolean('own_entry').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('writers_name_unique')
      .on(sql`lower(${t.name})`)
      .where(sql`not ${t.ownEntry}`),
    uniqueIndex('writers_user_id_unique').on(t.userId),
    uniqueIndex('writers_band_id_unique').on(t.bandId),
    // Not unique: for finding a name among own entries too.
    index('writers_name_idx').on(sql`lower(${t.name})`),
    check('writers_name_not_blank', sql`btrim(${t.name}) <> ''`),
    check('writers_one_owner', sql`${t.userId} is null or ${t.bandId} is null`),
    check('writers_years_order', sql`${t.diedYear} >= ${t.bornYear}`),
  ],
);

/** A song's writing credits, in credit order. */
export const songWriters = pgTable(
  'song_writers',
  {
    songId: uuid('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    /** Writers are never deleted while credited. */
    writerId: uuid('writer_id')
      .notNull()
      .references(() => writers.id, { onDelete: 'restrict' }),
    role: writerRole('role').notNull().default('words_and_music'),
    /** 0-based credit order ("Lennon–McCartney"). */
    position: smallint('position').notNull().default(0),
  },
  (t) => [
    primaryKey({ name: 'song_writers_pkey', columns: [t.songId, t.writerId] }),
    index('song_writers_writer_id_idx').on(t.writerId),
  ],
);

/* ------------------------------------------------------------------ */
/* Global song catalog                                                 */
/* ------------------------------------------------------------------ */

/** `draft` entries (from the importer) wait for an admin; only `published` ones are visible. */
export const catalogStatus = pgEnum('catalog_status', [
  'draft',
  'published',
  'rejected',
]);
export const catalogSource = pgEnum('catalog_source', ['admin', 'import']);

export const catalogImportStatus = pgEnum('catalog_import_status', [
  'running',
  'done',
  'failed',
]);

/**
 * Unused: runs of the old MusicBrainz importer. Kept for one release, because
 * the version being replaced still reads it during a deploy. Drop it in the
 * next one, with `musicbrainz_id` and `import_id` on `catalog_songs`.
 */
export const catalogImports = pgTable(
  'catalog_imports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    query: varchar('query', { length: 200 }).notNull(),
    limit: smallint('limit').notNull(),
    status: catalogImportStatus('status').notNull().default('running'),
    found: integer('found').notNull().default(0),
    created: integer('created').notNull().default(0),
    skipped: integer('skipped').notNull().default(0),
    error: text('error'),
    startedBy: uuid('started_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    startedAt: timestamptz('started_at').notNull().defaultNow(),
    finishedAt: timestamptz('finished_at'),
  },
  (t) => [
    // At most one import runs at a time.
    uniqueIndex('catalog_imports_one_running')
      .on(t.status)
      .where(sql`${t.status} = 'running'`),
  ],
);

/**
 * Shared, curated facts about well-known songs that anyone can add to their
 * library (as a private copy). Facts only: a chart is stored only for songs an
 * admin marked public domain.
 */
export const catalogSongs = pgTable(
  'catalog_songs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: varchar('title', { length: 200 }).notNull(),
    originalArtist: varchar('original_artist', { length: 200 }),
    year: smallint('year'),
    key: varchar('key', { length: 4 }),
    bpm: smallint('bpm'),
    timeSignature: varchar('time_signature', { length: 5 }),
    /** Same choices as a library song's; copied to the library on add. */
    theme: songTheme('theme'),
    durationSec: integer('duration_sec'),
    referenceUrl: text('reference_url'),
    publicDomain: boolean('public_domain').notNull().default(false),
    chart: text('chart'),
    status: catalogStatus('status').notNull(),
    source: catalogSource('source').notNull(),
    /** Unused; see `catalogImports`. */
    musicbrainzId: uuid('musicbrainz_id'),
    /** Unused; see `catalogImports`. */
    importId: uuid('import_id').references(() => catalogImports.id, {
      onDelete: 'set null',
    }),
    /** Which bundled public-domain song it came from (its `ref`); dedupes imports. */
    sourceRef: text('source_ref'),
    /** The importer's notes for the reviewing admin. */
    reviewNote: text('review_note'),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamptz('reviewed_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      'catalog_songs_key_format',
      sql`${t.key} ~ ${sql.raw(`'${MUSICAL_KEY_PATTERN}'`)}`,
    ),
    check(
      'catalog_songs_time_signature_format',
      sql`${t.timeSignature} ~ ${sql.raw(`'${TIME_SIGNATURE_PATTERN}'`)}`,
    ),
    check('catalog_songs_bpm_range', sql`${t.bpm} BETWEEN 20 AND 400`),
    check('catalog_songs_duration_nonnegative', sql`${t.durationSec} >= 0`),
    check('catalog_songs_year_range', sql`${t.year} BETWEEN 1000 AND 2100`),
    check(
      'catalog_songs_chart_public_domain',
      sql`${t.chart} IS NULL OR ${t.publicDomain}`,
    ),
    uniqueIndex('catalog_songs_musicbrainz_id_unique').on(t.musicbrainzId),
    uniqueIndex('catalog_songs_source_ref_unique').on(t.sourceRef),
    index('catalog_songs_status_title_idx').on(
      t.status,
      sql`lower(${t.title})`,
    ),
  ],
);

/** A catalog song's writing credits, in credit order. */
export const catalogSongWriters = pgTable(
  'catalog_song_writers',
  {
    catalogSongId: uuid('catalog_song_id')
      .notNull()
      .references(() => catalogSongs.id, { onDelete: 'cascade' }),
    writerId: uuid('writer_id')
      .notNull()
      .references(() => writers.id, { onDelete: 'restrict' }),
    role: writerRole('role').notNull().default('words_and_music'),
    position: smallint('position').notNull().default(0),
  },
  (t) => [
    primaryKey({
      name: 'catalog_song_writers_pkey',
      columns: [t.catalogSongId, t.writerId],
    }),
    index('catalog_song_writers_writer_id_idx').on(t.writerId),
  ],
);

export const relations = defineRelations(
  {
    users,
    oauthAccounts,
    sessions,
    bands,
    bandMembers,
    songs,
    setlists,
    setlistShares,
    setlistItems,
    writers,
    songWriters,
    catalogSongs,
    catalogSongWriters,
  },
  (r) => ({
    writers: {
      credits: r.many.songWriters(),
    },
    catalogSongs: {
      credits: r.many.catalogSongWriters(),
    },
    catalogSongWriters: {
      catalogSong: r.one.catalogSongs({
        from: r.catalogSongWriters.catalogSongId,
        to: r.catalogSongs.id,
        optional: false,
      }),
      writer: r.one.writers({
        from: r.catalogSongWriters.writerId,
        to: r.writers.id,
        optional: false,
      }),
    },
    songWriters: {
      song: r.one.songs({
        from: r.songWriters.songId,
        to: r.songs.id,
        optional: false,
      }),
      writer: r.one.writers({
        from: r.songWriters.writerId,
        to: r.writers.id,
        optional: false,
      }),
    },
    users: {
      oauthAccounts: r.many.oauthAccounts(),
      sessions: r.many.sessions(),
      bandMemberships: r.many.bandMembers(),
    },
    bands: {
      members: r.many.bandMembers(),
      songs: r.many.songs(),
      setlists: r.many.setlists(),
    },
    bandMembers: {
      band: r.one.bands({
        from: r.bandMembers.bandId,
        to: r.bands.id,
        optional: false,
      }),
      user: r.one.users({
        from: r.bandMembers.userId,
        to: r.users.id,
        optional: false,
      }),
    },
    songs: {
      band: r.one.bands({ from: r.songs.bandId, to: r.bands.id }),
      owner: r.one.users({ from: r.songs.ownerUserId, to: r.users.id }),
      credits: r.many.songWriters(),
    },
    setlists: {
      band: r.one.bands({ from: r.setlists.bandId, to: r.bands.id }),
      owner: r.one.users({ from: r.setlists.ownerUserId, to: r.users.id }),
      items: r.many.setlistItems(),
      shares: r.many.setlistShares(),
    },
    setlistShares: {
      setlist: r.one.setlists({
        from: r.setlistShares.setlistId,
        to: r.setlists.id,
        optional: false,
      }),
      user: r.one.users({ from: r.setlistShares.userId, to: r.users.id }),
      band: r.one.bands({ from: r.setlistShares.bandId, to: r.bands.id }),
    },
    setlistItems: {
      setlist: r.one.setlists({
        from: r.setlistItems.setlistId,
        to: r.setlists.id,
        optional: false,
      }),
      song: r.one.songs({ from: r.setlistItems.songId, to: r.songs.id }),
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
  }),
);
