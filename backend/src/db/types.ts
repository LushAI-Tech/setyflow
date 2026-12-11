import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type {
  bandMembers,
  bands,
  catalogImports,
  catalogSongs,
  oauthAccounts,
  relations,
  sessions,
  setlistItems,
  setlists,
  setlistShares,
  songs,
  songWriters,
  users,
  writers,
} from './schema.js';

/** The injected database: `@InjectDrizzle() private readonly db: Database`. */
export type Database = NodePgDatabase<typeof relations>;

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type OAuthAccount = typeof oauthAccounts.$inferSelect;
export type NewOAuthAccount = typeof oauthAccounts.$inferInsert;

export type Session = typeof sessions.$inferSelect;

export type Band = typeof bands.$inferSelect;
export type NewBand = typeof bands.$inferInsert;
export type BandMember = typeof bandMembers.$inferSelect;
export type BandRole = BandMember['role'];

export type Song = typeof songs.$inferSelect;
export type NewSong = typeof songs.$inferInsert;
export type SongTheme = NonNullable<Song['theme']>;

export type Setlist = typeof setlists.$inferSelect;
export type NewSetlist = typeof setlists.$inferInsert;

export type SetlistShare = typeof setlistShares.$inferSelect;
export type SetlistShareRole = SetlistShare['role'];
export type SetlistMemberAccess = Setlist['memberAccess'];

export type SetlistItem = typeof setlistItems.$inferSelect;
export type NewSetlistItem = typeof setlistItems.$inferInsert;
export type SetlistItemType = SetlistItem['type'];

export type Writer = typeof writers.$inferSelect;
export type SongWriter = typeof songWriters.$inferSelect;
export type WriterRole = SongWriter['role'];

export type CatalogSong = typeof catalogSongs.$inferSelect;
export type NewCatalogSong = typeof catalogSongs.$inferInsert;
export type CatalogStatus = CatalogSong['status'];
export type CatalogImport = typeof catalogImports.$inferSelect;
