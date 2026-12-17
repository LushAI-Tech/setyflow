/**
 * Rebuilds src/catalog/public-domain/songs.json from local clones of the sources:
 *   git clone https://github.com/mzealey/openhymnal
 *   git clone https://github.com/pathawks/christmas-songs
 *   yarn catalog:build-public-domain <openhymnal> <christmas-songs>
 *
 * Only hymns whose file says "copyright: public domain" are taken. A `ref` must
 * stay the same between builds: it's how the app knows a song is already imported.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PublicDomainSong } from '../src/catalog/public-domain/public-domain-song.js';

type Writers = PublicDomainSong['writers'];
type Section = { kind: 'verse' | 'chorus'; label: string; lines: string[] };

/** Works of people who died after this are still in copyright in life+70 countries (as of 2026). */
const DIED_RECENTLY = 1955;

/* ---------------------------- Open Hymnal (ABC) ---------------------------- */

/** Chords are written into the words as `[G]`; everything that reads words looks past them. */
const bare = (text: string) => text.replace(/\[[^\]]*\]/g, '');

/** First halves of the hyphenated words in the hymnal; after anything else the mark is a dash. */
const COMPOUND =
  /^["'(]*(all|awe|by|ever|heavy|idol|life|loving|olive|pole|prophet|sea|self|well)$/i;

/** One sung word, and how many syllables (notes) it takes. */
type Word = { text: string; syllables: number };

/**
 * Reads the words under the notes: `A- maz- ing * grace!` → Amazing, grace!
 * `*` and `_` hold the last syllable, `~` is a space, `\-` a real hyphen.
 */
export function abcWords(source: string): Word[] {
  const words: Word[] = [];
  let open = false;
  for (const token of source.split(/[\s|]+/)) {
    const chord = /^\[[^\]]*\]/.exec(token)?.[0] ?? '';
    const sung = token.slice(chord.length);
    if (/^[*_]*$/.test(sung)) {
      // The chord changes while the last syllable is held.
      if (chord && words.length) words[words.length - 1].text += chord;
      continue;
    }
    const syllable = sung.replace(/[*_]+/g, '');
    const continues = /(^|[^\\])-+$/.test(syllable);
    const text = syllable
      .replace(/\\-/g, '\u0000')
      .replace(/-/g, '')
      .replaceAll('\u0000', '-')
      .replace(/~+/g, ' ')
      .trim();
    if (text) {
      const inner = (syllable.match(/[^\\~-]-(?=[^-])/g) ?? []).length;
      if (open) {
        const last = words[words.length - 1];
        last.text += chord + text;
        last.syllables += 1 + inner;
      } else {
        words.push({ text: chord + text, syllables: 1 + inner });
      }
    }
    // `self\-` then `same` is one word with its hyphen.
    open = continues || /\\-$/.test(syllable);
  }
  return words.flatMap(({ text, syllables }) => {
    // The same mark is also a dash between two words: `grieve\- Jesus`.
    const dash = /^(.+?)-(.+)$/.exec(text);
    if (!dash || (COMPOUND.test(bare(dash[1])) && /^[a-z]/.test(bare(dash[2]))))
      return [{ text, syllables }];
    const before = Math.max(1, Math.round(syllables / 2));
    return [
      { text: `${dash[1]}—`, syllables: before },
      { text: dash[2], syllables: Math.max(1, syllables - before) },
    ];
  });
}

const NAME =
  /^["'(]*(I|I'\w+|God|Lord|Jesus|Christ|Savior|Spirit|Ghost|Father|Son|King|Him|His|He|Thee|Thy|Thou|Thine|Who|Whom|Heaven|Heav'n|Word|Redeemer|Lamb|Name|Israel)\b/;

/**
 * Splits sung words into lines of verse. The metre (`8 6 8 6`) says how many
 * syllables each line has; a break may move by one syllable to land on
 * punctuation. Without a metre that fits, lines break at punctuation.
 */
export function versify(words: Word[], metre: number[]): string[] {
  const total = words.reduce((n, w) => n + w.syllables, 0);
  let pattern = metre;
  const sum = metre.reduce((a, b) => a + b, 0);
  if (sum && Math.abs(sum * 2 - total) <= 2) {
    pattern = [...metre, ...metre];
  } else if (Math.abs(sum - total) > 2) {
    // A verse without its refrain: the first lines of the metre.
    let n = 0;
    const end = metre.findIndex((m) => Math.abs((n += m) - total) <= 1);
    pattern = end >= 0 ? metre.slice(0, end + 1) : [];
  }
  const lines: Word[][] = [[]];
  if (pattern.length) {
    let i = 0;
    for (const length of pattern.slice(0, -1)) {
      const line: Word[] = [];
      let best = { cost: Infinity, at: i };
      let n = 0;
      for (let j = i; j < words.length; j++) {
        n += words[j].syllables;
        line.push(words[j]);
        const pause = /[,.;:!?—]["')]*$/.test(bare(words[j].text));
        const cost = Math.abs(n - length) * 2 - (pause ? 3 : 0);
        if (Math.abs(n - length) <= 1 && cost < best.cost)
          best = { cost, at: j + 1 };
        if (n > length + 1) break;
      }
      if (best.at === i) return versify(words, []);
      lines[lines.length - 1] = words.slice(i, best.at);
      lines.push([]);
      i = best.at;
    }
    lines[lines.length - 1] = words.slice(i);
  } else {
    let n = 0;
    words.forEach((word, i) => {
      lines[lines.length - 1].push(word);
      n += word.syllables;
      const next = bare(words[i + 1]?.text ?? '');
      if (
        (n >= 6 && /[,.;:!?—]["')]*$/.test(bare(word.text))) ||
        (n >= 4 && /[.!?]["')]*$/.test(bare(word.text))) ||
        // Each line of verse starts with a capital, but so do names.
        (n >= 8 && /^["'(]*[A-Z]/.test(next) && !NAME.test(next))
      ) {
        lines.push([]);
        n = 0;
      }
    });
  }
  return lines
    .filter((l) => l.length)
    .map((l) => l.map((w) => w.text).join(' '));
}

/** The `w:` rows under the melody, one group per line of music. */
function lyricRows(body: string, chords?: string[][]): string[][] {
  let voice = '';
  let melody: string | undefined;
  const groups: string[][] = [];
  let lineOfMusic = -1;
  for (const line of body.split('\n')) {
    const start = /^\[V:\s*([^\]\s]+)/.exec(line);
    if (start) {
      voice = start[1];
      if (voice === melody) {
        groups.push([]);
        lineOfMusic++;
      }
    } else if (/^w:/.test(line)) {
      if (melody === undefined) {
        melody = voice;
        groups.push([]);
        lineOfMusic++;
      }
      // Other voices only echo the melody's words.
      if (voice !== melody) continue;
      const row = line.slice(2).trim();
      groups[groups.length - 1].push(
        chords ? withChords(row, chords[lineOfMusic] ?? []) : row,
      );
    }
  }
  return groups.filter((g) => g.length);
}

const VERSE_NUMBER = /^(\d+)\s*(?:\(alt\))?\s*[.,]\s*~?\s*/;

/** Further verses printed below the music, numbered `6.` */
function printedVerses(body: string): { number: number; lines: string[] }[] {
  const verses: { number: number; lines: string[] }[] = [];
  let current: { number: number; lines: string[] } | undefined;
  let inText = false;
  for (const raw of body.split('\n')) {
    if (/^%%begintext/.test(raw)) {
      inText = true;
      current = undefined;
    } else if (/^%%endtext/.test(raw)) {
      inText = false;
      current = undefined;
    }
    const isW = /^W:/.test(raw);
    if (!isW && (!inText || /^%%begintext/.test(raw))) continue;
    const line = raw
      .replace(/^(W:|%%)/, '')
      .replace(/(\\t)+/g, ' ')
      .replace(/~/g, ' ')
      .replace(/(\S*)\\-\s*(\S*)/g, (_, before: string, after: string) =>
        COMPOUND.test(before) && /^[a-z]/.test(after)
          ? `${before}-${after}`
          : `${before}— ${after}`.trimEnd(),
      )
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) {
      current = undefined;
      continue;
    }
    const number = VERSE_NUMBER.exec(line);
    if (number) {
      current = { number: Number(number[1]), lines: [] };
      verses.push(current);
    }
    current?.lines.push(line.replace(VERSE_NUMBER, ''));
  }
  return verses;
}

/** A word's place under the notes, blanks included, so rows can be compared. */
const tokensOf = (row: string) => row.split(/[\s|]+/).filter(Boolean);
const isSung = (token: string) => !/^[*_]*$/.test(bare(token));

/**
 * When a refrain starts partway through a line of music, its first words are
 * printed only under verse 1. They stand past the end of every other verse.
 */
function splitPickup(rows: string[]): { rows: string[]; pickup: string } {
  const [first, ...others] = rows.map(tokensOf);
  const end = Math.max(...others.map((t) => t.findLastIndex(isSung))) + 1;
  const extra = first.slice(end);
  if (extra.filter(isSung).length < 2) return { rows, pickup: '' };
  return {
    rows: [first, ...others].map((t) => t.slice(0, end).join(' ')),
    pickup: extra.join(' '),
  };
}

export function hymnSections(
  body: string,
  metre: number[],
  chords?: string[][],
): Section[] {
  const groups = lyricRows(body, chords);
  const count = Math.max(0, ...groups.map((g) => g.length));
  if (!count) return [];
  // Lines of music with one row of words are sung by everyone: a refrain when
  // they all come together at one end, part of each verse otherwise.
  const shared = count > 1 ? groups.map((g) => g.length === 1) : [];
  const first = shared.indexOf(true);
  const last = shared.lastIndexOf(true);
  const together = first >= 0 && shared.slice(first, last + 1).every(Boolean);
  const refrainAt = !together
    ? null
    : first === 0
      ? 'start'
      : last === groups.length - 1
        ? 'end'
        : null;
  const own = refrainAt ? groups.filter((_, i) => !shared[i]) : groups;
  let pickup = '';
  if (refrainAt === 'end') {
    let split = splitPickup(own[own.length - 1]);
    // Only verse 1 has words here: the whole line is the refrain's.
    while (!split.rows[0] && own.length > 1) {
      own.pop();
      pickup = `${split.pickup} ${pickup}`;
      split = splitPickup(own[own.length - 1]);
    }
    own[own.length - 1] = split.rows;
    pickup = `${split.pickup} ${pickup}`;
  }

  // Rows follow their verse down the page. A row with a new number starts that
  // verse: some files print the music twice to fit more verses.
  const sung = new Map<number, string>();
  let current: number[] = [];
  let lead = '';
  for (const rows of own) {
    const numbers = rows.map((r) => Number(VERSE_NUMBER.exec(r)?.[1]) || null);
    const texts = rows.map((r) => r.replace(VERSE_NUMBER, ''));
    if (numbers.some((n) => n !== null && !sung.has(n))) {
      const before = current;
      current = rows.map((_, i) => numbers[i] ?? before[i] ?? i + 1);
      for (const n of current) if (!sung.has(n)) sung.set(n, lead);
      lead = '';
    } else if (!current.length) {
      if (rows.length === 1) {
        // Sung by everyone before the numbered verses begin.
        lead += ` ${texts[0]}`;
        continue;
      }
      current = rows.map((_, i) => i + 1);
      for (const n of current) sung.set(n, lead);
      lead = '';
    }
    const fewer = rows.length < current.length;
    current.forEach((n, i) => {
      // With fewer rows than verses, a row without a number is for all the others.
      const at = numbers.includes(n)
        ? numbers.indexOf(n)
        : fewer
          ? numbers.indexOf(null)
          : i;
      sung.set(n, `${sung.get(n) ?? ''} ${texts[at] ?? ''}`);
    });
  }
  if (lead) sung.set(1, lead);

  const verses = [...sung].map(([number, text]) => ({
    number,
    lines: versify(abcWords(text), metre),
  }));
  for (const verse of printedVerses(body)) {
    if (!verses.some((v) => v.number === verse.number)) verses.push(verse);
  }
  const sections: Section[] = verses
    .filter((v) => v.lines.length)
    .sort((a, b) => a.number - b.number)
    .map((v) => ({
      kind: 'verse',
      label: `Verse ${v.number}`,
      lines: v.lines,
    }));

  if (refrainAt) {
    const words = abcWords(
      [pickup, ...groups.filter((_, i) => shared[i]).map((g) => g[0])].join(
        ' ',
      ),
    );
    const verseLines = verses[0].lines.length;
    const chorus: Section = {
      kind: 'chorus',
      label: '',
      lines: versify(
        words,
        refrainAt === 'end' ? metre.slice(verseLines) : metre,
      ),
    };
    sections.splice(refrainAt === 'start' ? 0 : 1, 0, chorus);
  }
  return sections.map((s) => ({ ...s, lines: onlyChanges(s.lines) }));
}

/** Puts each note's chord before the syllable sung on it. */
function withChords(row: string, chords: string[]): string {
  const number = VERSE_NUMBER.exec(row)?.[0] ?? '';
  let note = 0;
  const marked = tokensOf(
    // `rich-est` is two notes, like `rich- est`; `self\-same` is one.
    row.slice(number.length).replace(/(?<=[\w'])-(?=\w)/g, '- '),
  ).map((token) => {
    const chord = chords[note];
    note += isSung(token) ? 1 : token.length;
    return chord ? `[${chord}]${token}` : token;
  });
  return number + marked.join(' ');
}

/**
 * Every syllable carries its chord until here: keep the changes, and the first
 * of each line so it can be read alone, unless another follows a word later.
 */
function onlyChanges(lines: string[]): string[] {
  let current = '';
  return lines.map((line) => {
    const before = current;
    current = '';
    const kept = line.replace(/\[([^\]]*)\]/g, (mark, chord: string) => {
      if (chord === current) return '';
      current = chord;
      return mark;
    });
    current ||= before;
    const pickup = /^\[([^\]]*)\](\S+ ?)(?=\[)/.exec(kept);
    return pickup?.[1] === before ? kept.slice(before.length + 2) : kept;
  });
}

const toChart = (sections: Section[]) =>
  sections
    .map((s) =>
      [
        `{start_of_${s.kind}${s.label ? `: ${s.label}` : ''}}`,
        ...s.lines,
        `{end_of_${s.kind}}`,
      ].join('\n'),
    )
    .join('\n\n') + '\n';

/** `Newton, John (1725-1807)` → John Newton. Null for `unknown`, `from a German book…`. */
export function personName(source: string): string | null {
  const name = source
    .replace(/\(.*?\)/g, '')
    .replace(/\baka\.?\b.*$/i, '')
    .trim();
  const dated = /\(.*\d.*\)/.test(source);
  if (
    !name ||
    /^(from|unknown|none|anon|traditional|based|various)\b/i.test(name)
  )
    return null;
  const parts = name.split(',').map((p) => p.trim());
  if (parts.length === 2) return `${parts[1]} ${parts[0]}`;
  return dated && parts.length === 1 ? name : null;
}

function credits(header: (name: string) => string): {
  writers: Writers;
  recent: string[];
} {
  const writers: Writers = [];
  const recent: string[] = [];
  const add = (field: string, role: 'words' | 'music') => {
    for (const person of header(field).split(';')) {
      const name = personName(person);
      if (!name) continue;
      const died = /\(.*?(\d{4})?\s*-\s*(\d{4})?\s*\)/.exec(person);
      if (
        died &&
        (died[2] ? Number(died[2]) > DIED_RECENTLY : Number(died[1]) > 1850) &&
        !recent.includes(name)
      )
        recent.push(name);
      const known = writers.find((w) => w.name === name);
      if (!known) writers.push({ name, role });
      else if (known.role !== role) known.role = 'words_and_music';
    }
  };
  add('OHAUTHOR', 'words');
  // Whoever put the words into English wrote the words that are sung.
  add('OHTRANSLATOR', 'words');
  add('OHCOMPOSER', 'music');
  return { writers, recent };
}

const SHARP_STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;
const MAJORS = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];
const SHARP_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];
const MINORS = [
  'Cm',
  'C#m',
  'Dm',
  'Ebm',
  'Em',
  'Fm',
  'F#m',
  'Gm',
  'G#m',
  'Am',
  'Bbm',
  'Bm',
];
const pitchClass = (note: string) =>
  (SHARP_STEPS[note[0].toUpperCase() as 'C'] +
    (note[1] === '#' ? 1 : note[1] === 'b' ? 11 : 0)) %
  12;

/**
 * The files write every key as a major one, whatever the tune. The last bass
 * note tells them apart: the tonic for major, a third below it for minor. Any
 * other ending (an old mode) leaves the key empty.
 */
export function hymnKey(body: string): string | null {
  const signature = /^K:\s*([A-G][#b]?)/m.exec(body)?.[1];
  if (!signature) return null;
  const tonic = pitchClass(signature);
  const note = lastBassNote(body);
  if (!note) return null;
  // The note is written without its accidental: apply the key signature.
  const scale = [0, 2, 4, 5, 7, 9, 11].map((s) => (tonic + s) % 12);
  const natural = pitchClass(note[2]);
  const shift = { '^': 1, _: 11, '=': 0, '': null }[note[1]] ?? null;
  const flats = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'].includes(signature);
  const pitch =
    shift !== null
      ? (natural + shift) % 12
      : scale.includes(natural) && !altered(natural, signature)
        ? natural
        : (natural + (flats ? 11 : 1)) % 12;
  if (pitch === tonic) return MAJORS[tonic];
  if (pitch === (tonic + 9) % 12) return MINORS[pitch];
  return null;
}

/** The lowest of the notes the voices end on, as [, accidental, letter]. */
function lastBassNote(body: string): RegExpMatchArray | undefined {
  const lastLines = new Map(
    [...body.matchAll(/^\[V:\s*([^\]\s]+)\](.*)$/gm)].map((m) => [m[1], m[2]]),
  );
  const height = (m: RegExpMatchArray) =>
    (/[a-g]/.test(m[2]) ? 12 : 0) +
    SHARP_STEPS[m[2].toUpperCase() as 'C'] -
    12 * (m[3].match(/,/g) ?? []).length +
    12 * (m[3].match(/'/g) ?? []).length;
  return [...lastLines.values()]
    .flatMap((line) => {
      const bar = line
        .replace(/"[^"]*"|![^!]*!|\{[^}]*\}|\[[A-Z]:[^\]]*\]/g, '')
        .split('|')
        .findLast((b) => /[A-Ga-gxz]/.test(b));
      const end = /(\[[^\]]*\]|[_^=]?[A-Ga-g][,']*)[^A-Ga-g[\]]*$/.exec(
        bar ?? '',
      );
      return [...(end?.[1] ?? '').matchAll(/([_^=]?)([A-Ga-g])([,']*)/g)];
    })
    .sort((a, b) => height(a) - height(b))[0];
}

/** Whether the key signature sharpens or flattens this natural note. */
function altered(natural: number, signature: string): boolean {
  const order = [5, 0, 7, 2, 9, 4, 11]; // F C G D A E B
  const sharps = { G: 1, D: 2, A: 3, E: 4, B: 5 }[signature] ?? 0;
  const flats = { F: 1, Bb: 2, Eb: 3, Ab: 4, Db: 5, Gb: 6 }[signature] ?? 0;
  return (
    order.slice(0, sharps).includes(natural) ||
    (flats > 0 && order.slice(-flats).includes(natural))
  );
}

const tidy = (s: string) =>
  s.replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();

export function parseHymn(
  file: string,
  source: string,
): PublicDomainSong | null {
  const text = source.replace(/\r\n?/g, '\n');
  const header = (name: string) =>
    tidy(new RegExp(`^%${name}\\s+(.*)$`, 'm').exec(text)?.[1] ?? '');
  const body = text.slice(text.search(/^X:/m));
  const cLines = [...body.matchAll(/^C:(.*)$/gm)].map((m) => tidy(m[1]));
  const copyrightAt = cLines.findIndex((c) => /^copyright/i.test(c));
  if (!/^copyright:?\s*public domain\b/i.test(cLines[copyrightAt] ?? ''))
    return null;

  const title = tidy(/^T:(.*)$/m.exec(body)?.[1] ?? '');
  const metre = (/^[\d\s]+/.exec(header('OHMETRICAL'))?.[0] ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);
  const ref = `open-hymnal:${basename(file, '.abc')}`;
  const key = hymnKey(body);
  const chords =
    key && WITH_CHORDS.has(ref) ? hymnChords(body, key) : undefined;
  const sections = hymnSections(body, metre, chords ?? undefined);
  if (!title || !sections.length) return null;

  const { writers, recent } = credits(header);
  const creditText = cLines.slice(0, copyrightAt).join(' ');
  const year = /\b(1[0-9]{3})\b/.exec(creditText.split(/\bMusic:/)[0])?.[1];
  return {
    ref,
    collection: 'open-hymnal',
    title,
    year: year ? Number(year) : null,
    key,
    timeSignature: /^M:\s*(\d{1,2}\/\d{1,2})/m.exec(body)?.[1] ?? null,
    referenceUrl: 'https://github.com/mzealey/openhymnal',
    chart: toChart(sections),
    writers,
    note: [
      creditText,
      'Marked public domain by the Open Hymnal Project.',
      chords
        ? 'Chords were worked out by a program from the four-part music: play them through before publishing.'
        : 'Lyrics only, no chords.',
      recent.length
        ? `Check the rights: ${recent.join(', ')} may be too recent to be out of copyright everywhere.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/* ------------------------- Chords from four-part music ------------------------- */

/** Hymns whose worked-out chords are included. A trial, until someone has played them. */
const WITH_CHORDS = new Set(
  [
    'Abide_With_Me-Eventide',
    'Amazing_Grace-New_Britain',
    'Blessed_Assurance-Blessed_Assurance-Assurance',
    'Come_Thou_Fount-Nettleton',
    'Crown_Him_With_Many_Crowns-Diademata',
    'Holy_Holy_Holy-Nicaea',
    'It_Is_Well_With_My_Soul-It_Is_Well-Ville_Du_Havre',
    'The_Churchs_One_Foundation-Aurelia',
    'What_A_Friend_We_Have_In_Jesus-untitled',
    'When_I_Survey_The_Wondrous_Cross-Hamburg',
  ].map((name) => `open-hymnal:${name}`),
);

/** Times are in whole notes from the start. */
type Note = { pitch: number; start: number; end: number };
type Voice = {
  notes: Note[];
  /** When each sung note starts, for every line of music. */
  lines: number[][];
  bars: number[];
  end: number;
};

const abcLength = (source: string): number => {
  const [, count, slashes, divisor] = /^(\d*)(\/*)(\d*)$/.exec(source)!;
  return (
    Number(count || 1) /
    (slashes ? (divisor ? Number(divisor) : 2 ** slashes.length) : 1)
  );
};

/** Reads each voice's notes. Null for notation this doesn't know. */
function readVoices(
  body: string,
  signature: string,
): Map<string, Voice> | null {
  const unit = abcLength(/^L:\s*([\d/]+)/m.exec(body)?.[1] ?? '1/8');
  const voices = new Map<string, Voice>();
  for (const [, name, music] of body.matchAll(/^\[V:\s*([^\]\s]+)\](.*)$/gm)) {
    if (/&|\[[MLK]:|\(\d:|\([245-9]/.test(music)) return null;
    const voice = voices.get(name) ?? {
      notes: [],
      lines: [],
      bars: [],
      end: 0,
    };
    voices.set(name, voice);
    const line: number[] = [];
    voice.lines.push(line);
    let accidentals = new Map<string, number>();
    let triplet = 0;
    let longer = 1;
    const pitchOf = (mark: string, letter: string, octave: string) => {
      const natural = SHARP_STEPS[letter.toUpperCase() as 'C'];
      const at = letter.toUpperCase() + octave + (letter < 'a' ? '' : '^');
      if (mark)
        accidentals.set(at, { '^': 1, _: -1 }[mark[0]]! * mark.length || 0);
      const shift =
        accidentals.get(at) ??
        (altered(natural, signature)
          ? FLAT_SIGNATURES.includes(signature)
            ? -1
            : 1
          : 0);
      return (
        60 +
        natural +
        shift +
        (letter < 'a' ? 0 : 12) +
        12 *
          ((octave.match(/'/g) ?? []).length -
            (octave.match(/,/g) ?? []).length)
      );
    };
    const advance = (length: number, pitches: number[]) => {
      let duration = length * unit * longer;
      longer = 1;
      if (triplet) {
        duration *= 2 / 3;
        triplet--;
      }
      if (pitches.length) line.push(voice.end);
      for (const pitch of pitches)
        voice.notes.push({
          pitch,
          start: voice.end,
          end: voice.end + duration,
        });
      voice.end += duration;
    };
    const clean = music.replace(
      /"[^"]*"|![^!]*!|\{[^}]*\}|\[[A-Z]:[^\]]*\]/g,
      '',
    );
    const NOTE = /([_^=]*)([A-Ga-g])([,']*)([\d/]*)/g;
    for (const m of clean.matchAll(
      /(\(3)|(\|)|\[([^\]]*)\]([\d/]*)|([_^=]*)([A-Ga-g])([,']*)([\d/]*)(>?)|[xz]([\d/]*)/g,
    )) {
      if (m[1]) triplet = 3;
      else if (m[2]) {
        voice.bars.push(voice.end);
        accidentals = new Map();
      } else if (m[3] !== undefined) {
        const inner = [...m[3].matchAll(NOTE)];
        if (inner.length)
          advance(
            abcLength(inner[0][4]) * abcLength(m[4]),
            inner.map((n) => pitchOf(n[1], n[2], n[3])),
          );
      } else if (m[6]) {
        const dotted = m[9] === '>';
        if (dotted) longer = 1.5;
        advance(abcLength(m[8]), [pitchOf(m[5], m[6], m[7])]);
        if (dotted) longer = 0.5;
      } else advance(abcLength(m[10] ?? ''), []);
    }
  }
  return voices;
}

const FLAT_SIGNATURES = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];

type Chord = { root: number; tones: number[]; suffix: string; cost: number };

/** The chords to choose from: those of the key first, then the dominants that lead to them. */
function chordsOf(key: string): Chord[] {
  const minor = key.endsWith('m');
  // As degrees of the major scale with the same signature.
  const tonic = (pitchClass(key.replace('m', '')) + (minor ? 3 : 0)) % 12;
  const chords: Chord[] = [];
  for (let degree = 0; degree < 12; degree++) {
    const root = (tonic + degree) % 12;
    const add = (suffix: string, steps: number[], cost: number) =>
      chords.push({
        root,
        suffix,
        cost,
        tones: steps.map((s) => (root + s) % 12),
      });
    const home = [0, 5, 7].includes(degree);
    const dominant = minor ? degree === 4 : degree === 7;
    const leading = [2, 4, 9, 0, 7].includes(degree);
    add('', [0, 4, 7], home || dominant ? 0 : leading ? 1.4 : 2.4);
    add('m', [0, 3, 7], [2, 4, 9].includes(degree) ? 0.2 : 2);
    if (dominant || leading) add('7', [0, 4, 7, 10], dominant ? 0.4 : 1.6);
  }
  return chords;
}

/**
 * One chord per sung note, for every line of the melody. Each beat is scored
 * against every chord by the notes the voices sing; a change costs something,
 * less at the start of a bar, so passing notes don't each get a chord of their
 * own. The cheapest way through the whole hymn wins.
 */
export function hymnChords(body: string, key: string): string[][] | null {
  const signature = /^K:\s*([A-G][#b]?)/m.exec(body)?.[1];
  const time = /^M:\s*(\d+)\/(\d+)/m.exec(body);
  const voices = signature && time && readVoices(body, signature);
  if (!voices || voices.size < 2) return null;
  const all = [...voices.values()];
  const melody = all[0];
  if (all.some((v) => Math.abs(v.end - melody.end) > 1e-6)) return null;

  const beats = Number(time[1]);
  const compound = beats > 3 && beats % 3 === 0 && time[2] === '8';
  const beat = (compound ? 3 : 1) / Number(time[2]);
  const bar = beats / Number(time[2]);

  const slices: { start: number; end: number; position: number }[] = [];
  let from = 0;
  let carry = 0;
  for (const to of [...new Set([...melody.bars, melody.end])]) {
    const length = to - from;
    if (length < 1e-6) continue;
    // A short bar is a pickup, or half of one split across two lines.
    const short = length < bar - 1e-6;
    let position = !short ? 0 : from === 0 ? bar - length : carry;
    carry = short && from > 0 ? (carry + length) % bar : 0;
    for (let at = from; at < to - 1e-6;) {
      const next = Math.min(to, at + beat - ((position + 1e-9) % beat) + 1e-9);
      slices.push({ start: at, end: next, position });
      position += next - at;
      at = next;
    }
    from = to;
  }

  const chords = chordsOf(key);
  const home = pitchClass(key.replace('m', ''));
  const notes = all.flatMap((v) => v.notes);
  const bassAt = (time: number) =>
    Math.min(
      ...notes
        .filter((n) => n.start <= time + 1e-6 && n.end > time + 1e-6)
        .map((n) => n.pitch),
    ) % 12;
  const fit = (slice: (typeof slices)[number], chord: Chord) => {
    const sounding = notes.filter(
      (n) => n.start < slice.end - 1e-6 && n.end > slice.start + 1e-6,
    );
    if (!sounding.length) return 0;
    let score = -chord.cost;
    for (const n of sounding) {
      const share =
        (Math.min(n.end, slice.end) - Math.max(n.start, slice.start)) / beat;
      const onBeat = n.start <= slice.start + 1e-6 ? 1.3 : 1;
      score += (chord.tones.includes(n.pitch % 12) ? 1 : -1) * share * onBeat;
    }
    const bass = bassAt(slice.start);
    if (bass === chord.root) score += 0.7;
    // The home chord over its fifth, as in most endings, is the dominant delayed.
    if (chord.root === home && bass === (home + 7) % 12) score -= 2.5;
    if (bass === (home + 7) % 12 && chord.root === bass) score += 1;
    const has = (tone: number) => sounding.some((n) => n.pitch % 12 === tone);
    if (!has(chord.tones[1])) score -= 0.4;
    if (chord.tones.length > 3 && !has(chord.tones[3])) score -= 0.8;
    return score;
  };
  const changeCost = ({ start, position }: (typeof slices)[number]) =>
    position < 1e-6 || Math.abs(position - bar) < 1e-6
      ? 1.4
      : beats % 2 === 0 && Math.abs(position - bar / 2) < 1e-6
        ? 1.8
        : bassAt(start) === (home + 7) % 12
          ? 1.8
          : 3.8;

  let totals = chords.map((c) => (slices[0] ? fit(slices[0], c) : 0));
  const cameFrom: number[][] = [];
  for (const slice of slices.slice(1)) {
    const best = totals.indexOf(Math.max(...totals));
    const change = totals[best] - changeCost(slice);
    cameFrom.push(totals.map((t, i) => (t >= change ? i : best)));
    totals = chords.map((c, i) => Math.max(totals[i], change) + fit(slice, c));
  }
  let at = totals.indexOf(Math.max(...totals));
  const path = [at];
  for (const step of cameFrom.reverse()) path.unshift((at = step[at]));

  const names = FLAT_SIGNATURES.includes(signature) ? MAJORS : SHARP_NAMES;
  return melody.lines.map((line) =>
    line.map((start) => {
      const i = slices.findIndex((s) => start < s.end - 1e-6);
      const chord = chords[path[i]];
      return names[chord.root] + chord.suffix;
    }),
  );
}

/* ------------------------- Christmas Songs (ChordPro) ------------------------- */

const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function parseCarol(file: string, source: string): PublicDomainSong {
  const text = source.replace(/\r\n?/g, '\n');
  const meta = (...names: string[]) =>
    tidy(
      new RegExp(`^\\{(?:${names.join('|')})\\s*:(.*)\\}\\s*$`, 'm').exec(
        text,
      )?.[1] ?? '',
    );
  const chords = [...text.matchAll(/\[([A-G][^\]]*)\]/g)].map((m) => m[1]);
  const root = (chord: string | undefined) =>
    /^[A-G][#b]?m?(?!aj)/.exec(chord ?? '')?.[0] ?? null;

  // With a capo, `key` is what's heard but the chords are the shapes played.
  // The app wants the key the chart is written in.
  const sounding = meta('key') || null;
  const capo = Number(meta('capo')) || 0;
  let key = sounding;
  if (sounding && capo && chords.length) {
    const index = (pitchClass(sounding) - capo + 12) % 12;
    key = sounding.endsWith('m') ? MINORS[index] : NOTES[index];
  } else if (!sounding && root(chords[0]) === root(chords.at(-1))) {
    key = root(chords[0]);
  }

  const chart = text
    .split('\n')
    .map((l) => l.trimEnd())
    // Keep only what the app shows: words, chords, sections and comments.
    .filter(
      (l) =>
        !l.startsWith('#') &&
        (!l.startsWith('{') ||
          /^\{(soc|eoc|sov|eov|start_of|end_of|c:|ci:|comment)/.test(l)),
    )
    .map((l) => l.replace(/^(Verse \d+):?$/, '{c: $1}'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const credit = [
    ['Words', meta('text', 'words')],
    ['Music', meta('music')],
    ['By', meta('artist')],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}.`)
    .join(' ');
  return {
    ref: `christmas-songs:${basename(file, '.cho')}`,
    collection: 'christmas-songs',
    title: meta('title'),
    year: null,
    key,
    timeSignature: /^\d{1,2}\/\d{1,2}$/.exec(meta('time'))?.[0] ?? null,
    referenceUrl: 'https://github.com/pathawks/christmas-songs',
    chart: chart + '\n',
    writers: [],
    note: [
      credit,
      'Believed to be public domain by the Christmas Songs project.',
      chords.length
        ? capo
          ? `Chords are written in ${key} for a capo on fret ${capo} (sounds in ${sounding}).`
          : ''
        : 'Lyrics only, no chords.',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/* ---------------------------------- build ---------------------------------- */

const titleKey = (title: string) =>
  title
    .toLowerCase()
    .replace(/nowell/g, 'noel')
    .replace(/^the /, '')
    .replace(/[^a-z]/g, '');

/** A carol in both: keep the one with chords, else the hymnal's (it has key and writers). */
export function merge(
  carols: PublicDomainSong[],
  hymns: PublicDomainSong[],
): PublicDomainSong[] {
  const hasChords = (s: PublicDomainSong) => /\[[A-G]/.test(s.chart);
  const hymnByTitle = new Map(hymns.map((h) => [titleKey(h.title), h]));
  const replaced = new Set<string>();
  const kept = carols.flatMap((carol) => {
    const key = titleKey(carol.title);
    const twin = hymnByTitle.get(key);
    if (!twin) return [carol];
    if (!hasChords(carol)) return [];
    replaced.add(key);
    return [{ ...carol, year: twin.year, writers: twin.writers }];
  });
  return [...kept, ...hymns.filter((h) => !replaced.has(titleKey(h.title)))];
}

function read(dir: string, extension: string): [string, string][] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith(extension))
    .sort()
    .map((f) => {
      const bytes = readFileSync(join(dir, f));
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder('latin1').decode(bytes);
      }
      return [f, text];
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [hymnal, christmas] = process.argv.slice(2);
  if (!hymnal || !christmas) {
    console.error(
      'Usage: yarn catalog:build-public-domain <openhymnal> <christmas-songs>',
    );
    process.exit(1);
  }
  // `Complete` only: `Choir` holds choral versions of the same hymns.
  const files = read(join(hymnal, 'Complete'), '.abc');
  const hymns = files.flatMap(([f, text]) => parseHymn(f, text) ?? []);
  const carols = read(christmas, '.cho').map(([f, text]) =>
    parseCarol(f, text),
  );
  const songs = merge(carols, hymns);
  writeFileSync(
    fileURLToPath(
      new URL('../src/catalog/public-domain/songs.json', import.meta.url),
    ),
    JSON.stringify(songs, null, 2) + '\n',
  );
  console.log(
    `${songs.length} songs: ${songs.length - hymns.length} more than the ${hymns.length} public-domain hymns (of ${files.length}); ${carols.length} carols read.`,
  );
}
