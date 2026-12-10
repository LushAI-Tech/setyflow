import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WriterRole } from '../db/types.js';
import { type CatalogCandidate, SongSource } from './song-source.js';

const BASE_URL = 'https://musicbrainz.org/ws/2';
/** MusicBrainz allows one request per second per client; stay a little under. */
const MIN_INTERVAL_MS = 1100;
const MAX_ATTEMPTS = 4;

interface MbArtistCredit {
  name: string;
  joinphrase?: string;
}
interface MbRecording {
  id: string;
  score?: number;
  title: string;
  length?: number | null;
  video?: boolean;
  disambiguation?: string;
  'artist-credit'?: MbArtistCredit[];
  'first-release-date'?: string;
}
interface MbRelation {
  type: string;
  work?: { id: string };
  artist?: { name: string };
}

/** Composer → music, lyricist/librettist → words, writer → both. Other relations are ignored. */
const ROLE_BY_RELATION: Record<string, WriterRole> = {
  composer: 'music',
  lyricist: 'words',
  librettist: 'words',
  writer: 'words_and_music',
};

/**
 * Looks songs up in MusicBrainz (https://musicbrainz.org), an open music
 * database whose core data is CC0. Follows its API rules: a descriptive
 * User-Agent with contact details, at most one request per second, and
 * backing off on 503.
 */
@Injectable()
export class MusicBrainzSource extends SongSource {
  private readonly logger = new Logger(MusicBrainzSource.name);
  private readonly userAgent: string | undefined;
  private nextRequestAt = 0;
  /** Time between requests; tests set it to 0. */
  minIntervalMs = MIN_INTERVAL_MS;

  constructor(config: ConfigService) {
    super();
    this.userAgent = config.get<string>('MUSICBRAINZ_USER_AGENT')?.trim();
  }

  get configured(): boolean {
    return !!this.userAgent;
  }

  async search(query: string, limit: number): Promise<CatalogCandidate[]> {
    const params = new URLSearchParams({
      query,
      limit: String(Math.min(100, limit * 4)),
      fmt: 'json',
    });
    const { recordings = [] } = await this.get<{ recordings?: MbRecording[] }>(
      `/recording?${params}`,
    );

    // One recording per song: same title and artist → keep the earliest release.
    const bySong = new Map<string, CatalogCandidate & { score: number }>();
    for (const r of recordings) {
      if (r.video) continue;
      const artist = artistName(r['artist-credit']);
      const candidate = {
        musicbrainzId: r.id,
        title: r.title,
        artist,
        year: yearOf(r['first-release-date']),
        durationSec: r.length ? Math.round(r.length / 1000) : null,
        disambiguation: r.disambiguation || null,
        writers: [],
        score: r.score ?? 0,
      };
      const songKey = `${r.title.toLowerCase()}\u0000${artist?.toLowerCase() ?? ''}`;
      const kept = bySong.get(songKey);
      if (!kept || isBetter(candidate, kept)) bySong.set(songKey, candidate);
    }
    const chosen = [...bySong.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    const writersByWork = new Map<string, CatalogCandidate['writers']>();
    for (const candidate of chosen) {
      try {
        candidate.writers = await this.writersOf(
          candidate.musicbrainzId,
          writersByWork,
        );
      } catch (error) {
        // Writers are a bonus: keep the song without them.
        this.logger.warn(
          `No writers for ${candidate.musicbrainzId}: ${(error as Error).message}`,
        );
      }
    }
    return chosen.map(({ score: _score, ...candidate }) => candidate);
  }

  private async writersOf(
    recordingId: string,
    cache: Map<string, CatalogCandidate['writers']>,
  ): Promise<CatalogCandidate['writers']> {
    const recording = await this.get<{ relations?: MbRelation[] }>(
      `/recording/${recordingId}?inc=work-rels&fmt=json`,
    );
    const workId = recording.relations?.find(
      (rel) => rel.type === 'performance' && rel.work,
    )?.work?.id;
    if (!workId) return [];
    const cached = cache.get(workId);
    if (cached) return cached;

    const work = await this.get<{ relations?: MbRelation[] }>(
      `/work/${workId}?inc=artist-rels&fmt=json`,
    );
    const roles = new Map<string, Set<WriterRole>>();
    for (const rel of work.relations ?? []) {
      const role = ROLE_BY_RELATION[rel.type];
      const name = rel.artist?.name?.trim();
      if (!role || !name) continue;
      roles.set(name, (roles.get(name) ?? new Set()).add(role));
    }
    const writers = [...roles].map(([name, set]) => ({
      name,
      role:
        set.has('words_and_music') || (set.has('words') && set.has('music'))
          ? ('words_and_music' as const)
          : [...set][0],
    }));
    cache.set(workId, writers);
    return writers;
  }

  /** GET with the rate limit and retries on 503 (MusicBrainz's "slow down"). */
  private async get<T>(path: string): Promise<T> {
    if (!this.userAgent) throw new Error('MUSICBRAINZ_USER_AGENT is not set');
    for (let attempt = 1; ; attempt++) {
      const wait = this.nextRequestAt - Date.now();
      if (wait > 0) await sleep(wait);
      this.nextRequestAt = Date.now() + this.minIntervalMs;

      const res = await fetch(BASE_URL + path, {
        headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 503 && attempt < MAX_ATTEMPTS) {
        await sleep(this.minIntervalMs * 2 ** attempt);
        continue;
      }
      throw new Error(`MusicBrainz answered ${res.status} for ${path}`);
    }
  }
}

function artistName(credits: MbArtistCredit[] | undefined): string | null {
  if (!credits?.length) return null;
  return credits
    .map((c) => c.name + (c.joinphrase ?? ''))
    .join('')
    .trim();
}

function yearOf(date: string | undefined): number | null {
  const year = date ? Number(date.slice(0, 4)) : NaN;
  return Number.isInteger(year) && year >= 1000 ? year : null;
}

/** Prefer the earliest release; then the better search score. */
function isBetter(
  a: { year: number | null; score: number },
  b: { year: number | null; score: number },
): boolean {
  if (a.year !== null && (b.year === null || a.year < b.year)) return true;
  if (a.year === b.year) return a.score > b.score;
  return false;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
