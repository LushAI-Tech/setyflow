import type { WriterRole } from '../db/types.js';
import type { songThemes } from '../db/schema.js';

/** A song read from a web page. */
export interface LinkedSong {
  title: string;
  /** Who sings it. */
  artist: string | null;
  writers: { name: string; role: WriterRole }[];
  /** In the same form as a library song's key. */
  key: string | null;
  theme: (typeof songThemes)[number] | null;
  /** The lyrics, as ChordPro. */
  chart: string;
  /** The page it came from. */
  referenceUrl: string;
}

/**
 * A website songs can be added from. To support another one, write its
 * `SongSite` in `sites/` and add it to the list in `sites/index.ts`.
 */
export interface SongSite {
  /** Shown to people as a supported site. */
  name: string;
  /** Every host name it answers on. Pages are only ever fetched from these. */
  hosts: string[];
  /** Whether the address is one song's page, rather than a list or the home page. */
  isSongPage(url: URL): boolean;
  /** Null when the page has no song on it. */
  parse(html: string): Omit<LinkedSong, 'referenceUrl'> | null;
}
