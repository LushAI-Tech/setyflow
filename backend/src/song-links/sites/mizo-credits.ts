import type { LinkedSong } from '../song-site.js';
import { splitNames, type TextLine } from '../lyrics.js';

/** A credit as Mizo sites write it: `Phuahtu: …` (composer), `Satu(te): …` (singers). */
const CREDIT = /^([\p{L}\s&/()]{3,40}?)\s*:\s*(.*)$/u;
const COMPOSER = /\bphuahtu\b|\bcomposer\b/i;
const TRANSLATOR = /\blettu\b/i;
const TUNE = /\bthluk\b/i;
const SINGER = /\bsatu\b|\bartist\b|\bsinger\b/i;

export interface Credit {
  label: string;
  value: string;
}

/** The credit on a line, or null when it's something else. */
export function readCredit({ text }: Pick<TextLine, 'text'>): Credit | null {
  const [, label, value] = CREDIT.exec(text) ?? [];
  return label &&
    [COMPOSER, TRANSLATOR, TUNE, SINGER].some((r) => r.test(label))
    ? { label, value }
    : null;
}

/** Initials before a surname: `C. `, `J.H. `. */
const INITIALS = /(?<![\p{L}.])((?:\p{Lu}\.\s*)+)(?=\p{Lu}\p{Ll})/gu;

/**
 * Without `(L)`, which marks someone who has died, and with initials written
 * one way (`JH Lorrain`), so sites agree on who is who. Null when nobody is named.
 */
function personName(source: string): string | null {
  const name = source
    .replace(/\(\s*L\s*\)/gi, '')
    .replace(/\bRev\.(?=\p{L})/u, 'Rev. ')
    .replace(INITIALS, (dots) => dots.replace(/[.\s]/g, '') + ' ')
    .replace(/[\s,;&]+$/, '')
    .trim();
  return !name || /^(hria(t|k)? ?loh|unknown|[-–?.]+)$/i.test(name)
    ? null
    : name.slice(0, 200);
}

/** Who wrote and who sings a song. */
export function toPeople(
  credits: Credit[],
): Pick<LinkedSong, 'artist' | 'writers'> {
  const separateTune = credits.some((c) => TUNE.test(c.label));
  const writers: LinkedSong['writers'] = [];
  for (const { label, value } of credits) {
    const role = TUNE.test(label)
      ? 'music'
      : TRANSLATOR.test(label)
        ? 'words'
        : COMPOSER.test(label)
          ? separateTune
            ? 'words'
            : 'words_and_music'
          : null;
    if (!role) continue;
    for (const name of splitNames(value).flatMap((n) => personName(n) ?? [])) {
      const same = writers.find(
        (w) => w.name.toLowerCase() === name.toLowerCase(),
      );
      if (!same) writers.push({ name, role });
      else if (same.role !== role) same.role = 'words_and_music';
    }
  }
  return {
    artist: personName(credits.find((c) => SINGER.test(c.label))?.value ?? ''),
    writers: writers.slice(0, 20),
  };
}
