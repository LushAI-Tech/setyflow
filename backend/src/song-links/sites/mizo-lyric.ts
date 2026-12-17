import type { SongSite } from '../song-site.js';
import { parseHtml, stanzas, textLines, toChart } from '../lyrics.js';
import { type Credit, readCredit, toPeople } from './mizo-credits.js';

const THEMES = {
  gospel: 'christian',
  krismas: 'christian',
  lengzem: 'love',
} as const;

export const mizoLyric: SongSite = {
  name: 'mizolyric.com',
  hosts: ['www.mizolyric.com', 'mizolyric.com'],

  isSongPage: (url) => /^\/\d{4}\/\d{2}\/[^/]+\.html$/.test(url.pathname),

  parse(html) {
    const page = parseHtml(html);
    const title = page
      .querySelector('.post-title')
      ?.text.replace(/\s+/g, ' ')
      .trim();
    const body = page.querySelector('.post-body');
    if (!title || !body) return null;

    const lines = textLines(body);
    const credits: Credit[] = [];
    let start = 0;
    for (; start < lines.length; start++) {
      if (!lines[start].text) continue;
      const credit = readCredit(lines[start]);
      if (!credit) break;
      credits.push(credit);
    }
    const chart = toChart(stanzas(lines.slice(start)));
    if (!chart) return null;

    const tags = page
      .querySelectorAll('a[rel="tag"]')
      .map((a) => a.text.trim().toLowerCase());
    const theme = tags.find((t): t is keyof typeof THEMES => t in THEMES);
    return {
      title: title.slice(0, 200),
      ...toPeople(credits),
      key: null,
      theme: theme ? THEMES[theme] : null,
      chart,
    };
  },
};
