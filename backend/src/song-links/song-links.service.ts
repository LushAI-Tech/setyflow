import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PageFetcher } from './page-fetcher.js';
import { SONG_SITES } from './sites/index.js';
import type { LinkedSong } from './song-site.js';

/** With its first letter a capital, past any opening quote or bracket. */
const capitalized = (title: string) =>
  title.replace(/^[^\p{L}\p{N}]*\p{L}/u, (start) => start.toUpperCase());

/** Reads songs from the pages of supported sites. */
@Injectable()
export class SongLinksService {
  constructor(private readonly pages: PageFetcher) {}

  /** The names of the supported sites. */
  sites(): string[] {
    return SONG_SITES.map((s) => s.name);
  }

  async read(link: string): Promise<LinkedSong> {
    const given = new URL(link);
    const site = SONG_SITES.find((s) => s.hosts.includes(given.hostname));
    if (!site) {
      throw new BadRequestException(
        `url: This site isn't supported yet. Supported: ${this.sites().join(', ')}`,
      );
    }
    if (!site.isSongPage(given))
      throw new BadRequestException("url: Paste the link to one song's page");
    // Rebuilt from its parts: no port, sign-in details or tracking.
    const url = new URL(`https://${site.hosts[0]}${given.pathname}`);
    const html = await this.pages.get(
      url,
      (u) =>
        u.protocol === 'https:' && !u.port && site.hosts.includes(u.hostname),
    );
    const song = site.parse(html);
    if (!song)
      throw new UnprocessableEntityException('No song was found on that page');
    return {
      ...song,
      title: capitalized(song.title),
      referenceUrl: url.href,
    };
  }
}
