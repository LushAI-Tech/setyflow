import songs from '../src/catalog/public-domain/songs.json' with { type: 'json' };
import {
  MUSICAL_KEY_PATTERN,
  TIME_SIGNATURE_PATTERN,
} from '../src/db/schema.js';
import {
  abcWords,
  hymnChords,
  hymnKey,
  hymnSections,
  parseCarol,
  parseHymn,
  personName,
  versify,
} from './build-public-domain-songs.js';

const text = (source: string) => abcWords(source).map((w) => w.text);

describe('building the public-domain songs', () => {
  it('joins the syllables under the notes into words', () => {
    expect(text('A- maz- ing * grace! How~sweet')).toEqual([
      'Amazing',
      'grace!',
      'How sweet',
    ]);
    expect(text('self\\- right- eous- ness')).toEqual(['self-righteousness']);
    expect(text('who grieve\\- Je- sus')).toEqual(['who', 'grieve—', 'Jesus']);
  });

  it('breaks lines by the metre', () => {
    const words = abcWords(
      'A- maz- ing grace! How sweet the sound That saved a wretch like me!',
    );
    expect(versify(words, [8, 6])).toEqual([
      'Amazing grace! How sweet the sound',
      'That saved a wretch like me!',
    ]);
  });

  it('gives the refrain the words it starts with under verse 1', () => {
    const body = [
      '[V: S1V1] C C C C | C C',
      'w: 1.~One two three four. It is',
      'w: 2.~Five six sev- en.',
      '[V: S1V1] C C C C |]',
      'w: well with my soul.',
    ].join('\n');
    expect(hymnSections(body, [])).toEqual([
      { kind: 'verse', label: 'Verse 1', lines: ['One two three four.'] },
      { kind: 'chorus', label: '', lines: ['It is well with my soul.'] },
      { kind: 'verse', label: 'Verse 2', lines: ['Five six seven.'] },
    ]);
  });

  it('starts new verses when the music is printed again', () => {
    const body = [
      '[V: S1V1] C C |',
      'w: 1.~One here.',
      'w: 2.~Two here.',
      '[V: S1V1] C C |]',
      'w: 3.~Three here.',
      'w: 4.~Four here.',
    ].join('\n');
    expect(hymnSections(body, []).map((s) => s.label)).toEqual([
      'Verse 1',
      'Verse 2',
      'Verse 3',
      'Verse 4',
    ]);
  });

  it('tells a minor key from the major one the file names', () => {
    expect(hymnKey('K: G % key\n[V: B] D, | G,,2 |]')).toBe('G');
    expect(hymnKey('K: G % key\n[V: B] B,, | E,,2 |]')).toBe('Em');
    expect(hymnKey('K: G % key\n[V: B] B,, | A,,2 |]')).toBeNull();
  });

  const cadence = [
    'M: 4/4',
    'L: 1/4',
    'K: C',
    '[V: S] c c d B | c4 |]',
    'w: 1.~Sing we now\\- a- men.',
    'w: 2.~Praise for ev- er- more.',
    '[V: A] G A A G | G4 |]',
    '[V: T] E F F D | E4 |]',
    '[V: B] C, F, D, G,, | C,4 |]',
  ].join('\n');

  it('works chords out from the voices, one per note of the melody', () => {
    const [line] = hymnChords(cadence, 'C')!;
    expect(line).toHaveLength(5);
    expect(line[0]).toBe('C');
    expect(line[3]).toMatch(/^G7?$/);
    expect(line[4]).toBe('C');
  });

  it('applies the key signature and gives no chords when voices do not line up', () => {
    const inD = 'M: 3/4\nL: 1/4\nK: D\n[V: S] F3 |]\n[V: B] D,3 |]';
    expect(hymnChords(inD, 'D')).toEqual([['D']]);
    expect(hymnChords(inD.replace('D,3', 'D,2'), 'D')).toBeNull();
  });

  it('puts chords on the syllables without changing the words', () => {
    const chords = hymnChords(cadence, 'C')!;
    const lines = (c?: string[][]) =>
      hymnSections(cadence, [], c).flatMap((s) => s.lines);
    const marked = lines(chords);
    expect(marked[0]).toMatch(/^\[C\]Sing/);
    expect(marked.map((l) => l.replace(/\[[^\]]*\]/g, ''))).toEqual(lines());
  });

  it('reads names, and skips what is not a person', () => {
    expect(personName('Newton, John (1725-1807)')).toBe('John Newton');
    expect(personName('from Geistreiches Gesangbuch, 1698')).toBeNull();
    expect(personName('unknown')).toBeNull();
  });

  it('leaves out hymns that are not marked public domain', () => {
    const hymn = (copyright: string) =>
      `X: 1\nT: Title\nC: copyright: ${copyright}\nK: C\n[V: A] C |]\nw: Word.\n`;
    expect(parseHymn('A.abc', hymn('public domain.  A score.'))).not.toBeNull();
    expect(
      parseHymn('A.abc', hymn('Words: Copyright 2009, Someone.')),
    ).toBeNull();
    expect(
      parseHymn('A.abc', hymn('Melody, public domain.  Setting: Copyright')),
    ).toBeNull();
  });

  it('uses the key the chords are written in when there is a capo', () => {
    const song = parseCarol(
      'A.cho',
      '{title: A}\n{key: Bb}\n{capo: 3}\n[G]One [D]two [G]three\n',
    );
    expect(song.key).toBe('G');
    expect(song.chart).toBe('[G]One [D]two [G]three\n');
  });
});

describe('songs.json', () => {
  it('holds songs the catalog accepts, each with its own ref', () => {
    expect(songs.length).toBeGreaterThan(250);
    expect(new Set(songs.map((s) => s.ref)).size).toBe(songs.length);
    for (const s of songs) {
      expect(s.title.length, s.ref).toBeGreaterThan(0);
      expect(s.title.length, s.ref).toBeLessThanOrEqual(200);
      expect(s.chart.trim(), s.ref).not.toBe('');
      // No leftovers of the sheet music's markup, or broken characters.
      expect(s.chart, s.ref).not.toMatch(/[~*\\\uFFFD]|%%|&amp;/);
      for (const [, chord] of s.chart.matchAll(/\[([^\]]*)\]/g))
        if (s.collection === 'open-hymnal')
          expect(chord, s.ref).toMatch(/^[A-G][#b]?m?7?$/);
      if (s.key) expect(s.key, s.ref).toMatch(new RegExp(MUSICAL_KEY_PATTERN));
      if (s.timeSignature)
        expect(s.timeSignature).toMatch(new RegExp(TIME_SIGNATURE_PATTERN));
    }
  });
});
