import type { SongSite } from '../song-site.js';
import { mizoLyric } from './mizo-lyric.js';
import { mizoLyrics } from './mizo-lyrics.js';

/** The sites songs can be added from so far. */
export const SONG_SITES: SongSite[] = [mizoLyric, mizoLyrics];
