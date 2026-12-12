import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MusicBrainzSource } from './musicbrainz.source.js';

const REC_OLD = 'aaaaaaaa-0000-4000-8000-000000000001';
const REC_LIVE = 'aaaaaaaa-0000-4000-8000-000000000002';
const REC_OTHER = 'aaaaaaaa-0000-4000-8000-000000000003';
const REC_VIDEO = 'aaaaaaaa-0000-4000-8000-000000000004';

function source(userAgent = 'Setyflow-test/0.1 (test@example.com)') {
  const s = new MusicBrainzSource(
    new ConfigService({ MUSICBRAINZ_USER_AGENT: userAgent }),
  );
  s.minIntervalMs = 0;
  return s;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function fakeMusicBrainz(overrides: Record<string, () => Response> = {}) {
  const calls: { url: string; userAgent: string | null }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url, userAgent: headers.get('User-Agent') });
    const path = url.replace('https://musicbrainz.org/ws/2', '');
    for (const [prefix, respond] of Object.entries(overrides))
      if (path.startsWith(prefix)) return respond();
    if (path.startsWith('/recording?'))
      return json({
        recordings: [
          {
            id: REC_LIVE,
            score: 100,
            title: 'Amazing Grace',
            length: 250_000,
            'artist-credit': [{ name: 'Choir' }],
            'first-release-date': '2001-01-01',
          },
          {
            id: REC_OLD,
            score: 90,
            title: 'Amazing Grace',
            length: 240_400,
            'artist-credit': [{ name: 'Choir' }],
            'first-release-date': '1972-05',
          },
          {
            id: REC_OTHER,
            score: 80,
            title: 'Holy Holy Holy',
            'artist-credit': [{ name: 'A', joinphrase: ' & ' }, { name: 'B' }],
          },
          { id: REC_VIDEO, score: 99, title: 'Video', video: true },
        ],
      });
    if (path.startsWith(`/recording/${REC_OLD}`))
      return json({
        relations: [{ type: 'performance', work: { id: 'work-1' } }],
      });
    if (path.startsWith('/recording/')) return json({ relations: [] });
    if (path.startsWith('/work/work-1'))
      return json({
        relations: [
          { type: 'lyricist', artist: { name: 'John Newton' } },
          { type: 'composer', artist: { name: 'Traditional' } },
          { type: 'lyricist', artist: { name: 'Both Hands' } },
          { type: 'composer', artist: { name: 'Both Hands' } },
          { type: 'arranger', artist: { name: 'Ignored' } },
        ],
      });
    return json({}, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

describe('MusicBrainzSource', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is configured only with a User-Agent', () => {
    expect(source().configured).toBe(true);
    expect(new MusicBrainzSource(new ConfigService({})).configured).toBe(false);
  });

  it('keeps one recording per song (the earliest), skips videos, maps writer roles', async () => {
    const calls = fakeMusicBrainz();
    const found = await source().search('amazing grace', 10);

    expect(found).toEqual([
      {
        musicbrainzId: REC_OLD,
        title: 'Amazing Grace',
        artist: 'Choir',
        year: 1972,
        durationSec: 240,
        disambiguation: null,
        writers: [
          { name: 'John Newton', role: 'words' },
          { name: 'Traditional', role: 'music' },
          { name: 'Both Hands', role: 'words_and_music' },
        ],
      },
      {
        musicbrainzId: REC_OTHER,
        title: 'Holy Holy Holy',
        artist: 'A & B',
        year: null,
        durationSec: null,
        disambiguation: null,
        writers: [],
      },
    ]);
    expect(calls[0].url).toContain('query=amazing+grace');
    expect(calls[0].url).toContain('limit=40');
    expect(calls.every((c) => c.userAgent?.startsWith('Setyflow-test'))).toBe(
      true,
    );
  });

  it('retries when MusicBrainz asks to slow down', async () => {
    let busy = 2;
    fakeMusicBrainz({
      '/recording?': () =>
        busy-- > 0 ? json({}, 503) : json({ recordings: [] }),
    });
    await expect(source().search('x', 5)).resolves.toEqual([]);
    expect(busy).toBe(-1);
  });

  it('fails clearly on other errors', async () => {
    fakeMusicBrainz({ '/recording?': () => json({}, 500) });
    await expect(source().search('x', 5)).rejects.toThrow(
      'MusicBrainz answered 500',
    );
  });
});
