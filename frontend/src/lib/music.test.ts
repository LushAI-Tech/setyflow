import { describe, expect, it } from 'vitest'
import {
  chartWords,
  formatDuration,
  TIME_SIGNATURES,
  timeSignatureOptions,
  formatLength,
  parseChordPro,
  parseDuration,
  semitonesBetween,
  transposeChord,
  transposeKey,
} from './music'

describe('keys', () => {
  it('finds the shortest distance between keys', () => {
    expect(semitonesBetween('C', 'D')).toBe(2)
    expect(semitonesBetween('C', 'Bb')).toBe(-2)
    expect(semitonesBetween('Am', 'C#m')).toBe(4)
    expect(semitonesBetween('G', 'G')).toBe(0)
    expect(semitonesBetween('G', 'nope')).toBe(0)
  })

  it('transposes keys with conventional spelling', () => {
    expect(transposeKey('C', 1)).toBe('Db')
    expect(transposeKey('C', 6)).toBe('F#')
    expect(transposeKey('A', 1)).toBe('Bb')
    expect(transposeKey('Am', 1)).toBe('Bbm')
    expect(transposeKey('Em', 2)).toBe('F#m')
    expect(transposeKey('G', -7)).toBe('C')
  })
})

describe('chords', () => {
  it('transposes root, quality and bass', () => {
    expect(transposeChord('Am7', 2, 'D')).toBe('Bm7')
    expect(transposeChord('C/E', 2, 'D')).toBe('D/F#')
    expect(transposeChord('F#m', 1, 'Bb')).toBe('Gm')
    expect(transposeChord('Csus4', 3, 'Eb')).toBe('Ebsus4')
    expect(transposeChord('G', 1, 'Ab')).toBe('Ab')
  })

  it('leaves non-chords and zero shifts alone', () => {
    expect(transposeChord('N.C.', 3)).toBe('N.C.')
    expect(transposeChord('x2', 3)).toBe('x2')
    expect(transposeChord('Am', 12)).toBe('Am')
  })
})

describe('ChordPro', () => {
  const source = [
    '{title: Midnight Drive}',
    '{key: G}',
    '# a private note',
    '[G]Headlights on the [Em]river',
    '{c: Build}',
    '{soc}',
    'Drive [C]on, [D/F#]',
    '{eoc}',
  ].join('\n')

  it('parses metadata, chords, comments and sections', () => {
    const chart = parseChordPro(source)
    expect(chart.title).toBe('Midnight Drive')
    expect(chart.key).toBe('G')
    expect(chart.blocks.map((b) => b.kind)).toEqual(['plain', 'chorus'])
    expect(chart.blocks[0].lines[0]).toEqual({
      kind: 'lyrics',
      segments: [
        { chord: 'G', text: 'Headlights on the ' },
        { chord: 'Em', text: 'river' },
      ],
    })
    expect(chart.blocks[0].lines[1]).toEqual({ kind: 'comment', text: 'Build' })
  })

  it('keeps lyrics before the first chord and chords at the end of a line', () => {
    const [line] = parseChordPro(source).blocks[1].lines
    expect(line).toEqual({
      kind: 'lyrics',
      segments: [
        { chord: null, text: 'Drive ' },
        { chord: 'C', text: 'on, ' },
        { chord: 'D/F#', text: '' },
      ],
    })
  })

  it('transposes every chord', () => {
    const chart = parseChordPro(source, 2, 'A')
    const chords = chart.blocks.flatMap((b) =>
      b.lines.flatMap((l) => (l.kind === 'lyrics' ? l.segments.map((s) => s.chord) : [])),
    )
    expect(chords.filter(Boolean)).toEqual(['A', 'F#m', 'D', 'E/G#'])
  })
})

describe('durations', () => {
  it('formats', () => {
    expect(formatDuration(245)).toBe('4:05')
    expect(formatDuration(3725)).toBe('1:02:05')
    expect(formatDuration(null)).toBe('–')
    expect(formatLength(3725)).toBe('1 h 2 min')
    expect(formatLength(540)).toBe('9 min')
  })

  it('parses what people type', () => {
    expect(parseDuration('4:05')).toBe(245)
    expect(parseDuration('1:02:05')).toBe(3725)
    expect(parseDuration('245')).toBe(245)
    expect(parseDuration('4 min')).toBe(240)
    expect(parseDuration('')).toBeNull()
    expect(parseDuration('4:75')).toBeUndefined()
    expect(parseDuration('abc')).toBeUndefined()
  })
})

describe('timeSignatureOptions', () => {
  it('lists the common ones first', () => {
    expect(TIME_SIGNATURES.slice(0, 3)).toEqual(['4/4', '2/4', '3/4'])
    expect(new Set(TIME_SIGNATURES).size).toBe(TIME_SIGNATURES.length)
    expect(timeSignatureOptions('')).toEqual(TIME_SIGNATURES)
    expect(timeSignatureOptions('6/8')).toEqual(TIME_SIGNATURES)
  })

  it("keeps a song's unusual signature on offer", () => {
    expect(timeSignatureOptions('11/8')).toEqual([...TIME_SIGNATURES, '11/8'])
  })
})

describe('chartWords', () => {
  const words = (line: string) => {
    const [first] = parseChordPro(line).blocks[0].lines
    if (first.kind !== 'lyrics') throw new Error('Not a lyric line')
    return chartWords(first.segments).map((w) => w.map((s) => (s.chord ? `[${s.chord}]` : '') + s.text).join('|'))
  }

  it('splits lines between words', () => {
    expect(words('[G]Morning on the [C]water')).toEqual(['[G]Morning ', 'on ', 'the ', '[C]water'])
  })

  it('keeps a word whole when a chord falls inside it', () => {
    expect(words('over the wa[G]ter now')).toEqual(['over ', 'the ', 'wa|[G]ter ', 'now'])
  })

  it('keeps short words together under a long chord', () => {
    expect(words('[F#m7/B]I am on my way')).toEqual(['[F#m7/B]I am on my ', 'way'])
  })

  it('keeps chords without words, and every character', () => {
    expect(words('[G] [C] [D]')).toEqual(['[G] ', '[C] ', '[D]'])
    expect(words('  two  spaces[A]').join('')).toBe('  two  spaces|[A]')
  })
})
