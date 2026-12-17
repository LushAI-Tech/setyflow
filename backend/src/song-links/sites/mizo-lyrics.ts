import { MUSICAL_KEY_PATTERN } from '../../db/schema.js';
import { parseHtml, stanzas, textLines, toChart } from '../lyrics.js';
import type { SongSite } from '../song-site.js';
import { readCredit, toPeople } from './mizo-credits.js';

/** `Doh is E♭` or `Key: D`, sometimes after a hymnbook number. */
const KEY = /\b(?:doh\s+is|key\s*:)\s*([A-G])\s*([#♯b♭]?)(m?)(?![\p{L}\d])/iu;

function musicalKey(text: string): string | null {
  const [, note, accidental, minor] = KEY.exec(text) ?? [];
  if (!note) return null;
  const sign = accidental && (/[#♯]/.test(accidental) ? '#' : 'b');
  const key = note.toUpperCase() + sign + minor.toLowerCase();
  return new RegExp(MUSICAL_KEY_PATTERN).test(key) ? key : null;
}

/** A hymnbook's own heading, typed above the lyrics: `158. KOI HIJONGLE … Doh is D`. */
const isHymnbookHeading = (lines: string[]) =>
  lines.length <= 3 &&
  (/^\d+\.\s*\p{Lu}{2,}/u.test(lines[0]) ||
    /^\p{Lu}{2,}[^\p{Ll}]*\s[^\p{Ll}]*$/u.test(lines[0]) ||
    KEY.test(lines.join(' ')));

const tidy = (text = '') => text.replace(/\s+/g, ' ').trim();

/** `SING IT` → `Sing it`. */
const uncapitalized = (title: string) =>
  title === title.toUpperCase()
    ? title.slice(0, 1) + title.slice(1).toLowerCase()
    : title;

export const mizoLyrics: SongSite = {
  name: 'mizolyrics.com',
  hosts: ['mizolyrics.com', 'www.mizolyrics.com'],

  isSongPage: (url) =>
    /^\/lyrics\/inpui\/view\/\d+:\d+(:[^/]*)?$/.test(url.pathname),

  parse(html) {
    const page = parseHtml(html);
    const heading = page.querySelector('.panel-title');
    const body = page.querySelector('.panel-body > div');
    const firstLine = tidy(heading?.querySelector('b')?.text);
    if (!heading || !body || !firstLine) return null;

    // Songs better known by another name have it in capitals above the
    // lyrics, and as people write it in `First line (Known name)`.
    const capitals = body.querySelector('h4');
    const knownAs = tidy(capitals?.text);
    capitals?.remove();
    const described = tidy(
      page.querySelector('meta[name="description"]')?.getAttribute('content'),
    );
    const title = !knownAs
      ? firstLine
      : described.toLowerCase().endsWith(`(${knownAs.toLowerCase()})`)
        ? described.slice(-knownAs.length - 1, -1)
        : knownAs;

    const groups = stanzas(textLines(body));
    while (groups.length && isHymnbookHeading(groups[0].map((l) => l.text)))
      groups.shift();
    const chart = toChart(groups);
    if (!chart) return null;

    const details = textLines(heading);
    return {
      title: uncapitalized(title).slice(0, 200),
      ...toPeople(details.flatMap((l) => readCredit(l) ?? [])),
      key: musicalKey(
        details
          .slice(1)
          .map((l) => l.text)
          .join('\n'),
      ),
      theme: null,
      chart,
    };
  },
};
