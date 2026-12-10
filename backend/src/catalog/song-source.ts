import type { WriterRole } from '../db/types.js';

/** A song found by a source (e.g. MusicBrainz), before cleaning. */
export interface CatalogCandidate {
  musicbrainzId: string;
  title: string;
  artist: string | null;
  year: number | null;
  durationSec: number | null;
  /** MusicBrainz's own note on the recording, e.g. "live" or "acoustic". */
  disambiguation: string | null;
  writers: { name: string; role: WriterRole }[];
}

/** Where the importer looks songs up. Swapped for a fake in tests. */
export abstract class SongSource {
  /** False when required settings are missing; imports then answer 503. */
  abstract readonly configured: boolean;
  /** Up to `limit` distinct songs for the query, with their writers. */
  abstract search(query: string, limit: number): Promise<CatalogCandidate[]>;
}

/** A cleaned catalog entry proposed for review. */
export interface NormalizedEntry {
  musicbrainzId: string;
  title: string;
  originalArtist: string | null;
  year: number | null;
  writers: { name: string; role: WriterRole }[];
  /** A short note for the reviewing admin, or null. */
  note: string | null;
}

/** Cleans and de-duplicates candidates (Claude in production). Swapped for a fake in tests. */
export abstract class CatalogNormalizer {
  abstract readonly configured: boolean;
  abstract normalize(
    query: string,
    candidates: CatalogCandidate[],
  ): Promise<NormalizedEntry[]>;
}
