import { describe, expect, it } from 'vitest'
import { formatLyricLine, headingOf, isEmptyDoc, parseLyricLine, section, toChartDoc, toChordPro } from './chart-doc'
import { parseChordPro } from './music'

const sample = [
  '{title: Midnight Drive}',
  '{key: G}',
  '# a private note',
  '[G]Headlights on the [Em]river',
  '{c: Build}',
  '',
  '{start_of_verse: Verse 1}',
  '[G]Morning on the [Em]water',
  '',
  'Second [C]stanza',
  '{end_of_verse}',
  '',
  '{soc}',
  'Drive [C]on, [D/F#]',
  '{eoc}',
  '{sob: Bridge}',
  '[Em]Slow it [C]down',
  '{eob}',
  '{start_of_tab}',
  'e|--0--3--|',
  '{end_of_tab}',
  '{x_custom: keep me}',
].join('\n')

describe('toChartDoc / toChordPro', () => {
  it('reads sections, their names and their lines', () => {
    const doc = toChartDoc(sample)
    expect(doc.sections.map((s) => [s.kind, s.label])).toEqual([
      ['plain', ''],
      ['verse', 'Verse 1'],
      ['chorus', ''],
      ['bridge', 'Bridge'],
      ['tab', ''],
      ['plain', ''],
    ])
    expect(doc.sections[0].lines.map((l) => l.kind)).toEqual(['raw', 'raw', 'raw', 'lyrics', 'cue'])
    // Blank lines inside a section stay; around sections they're just spacing.
    expect(doc.sections[1].lines.map((l) => (l.kind === 'lyrics' ? l.text : l.kind))).toEqual(['Morning on the water', '', 'Second stanza'])
    // Tab lines keep their brackets and dashes as they are.
    expect(doc.sections[4].lines[0]).toMatchObject({ kind: 'lyrics', text: 'e|--0--3--|', chords: [] })
  })

  it('writes back a chart that renders the same', () => {
    const again = toChordPro(toChartDoc(sample))
    expect(parseChordPro(again)).toEqual(parseChordPro(sample))
    // Things it doesn't know about are written back as they were.
    expect(again).toContain('# a private note')
    expect(again).toContain('{x_custom: keep me}')
    expect(again).toContain('{start_of_verse: Verse 1}')
    // And reading it again changes nothing.
    expect(toChordPro(toChartDoc(again))).toBe(again)
  })

  it('keeps a named section that has no lines yet', () => {
    const doc = { sections: [section('verse', 'Verse 1'), section('chorus')] }
    expect(toChordPro(doc)).toBe('{start_of_verse: Verse 1}\n{end_of_verse}\n\n{start_of_chorus}\n{end_of_chorus}\n')
    expect(toChartDoc(toChordPro(doc)).sections.map((s) => s.label || s.kind)).toEqual(['Verse 1', 'chorus'])
    expect(isEmptyDoc(doc)).toBe(true)
  })
})

describe('lyric lines', () => {
  it('puts chords at the letter they are over', () => {
    const line = parseLyricLine('[G]Head[Em]lights on')
    expect(line.text).toBe('Headlights on')
    expect(line.chords.map((c) => [c.at, c.chord])).toEqual([[0, 'G'], [4, 'Em']])
    expect(formatLyricLine(line)).toBe('[G]Head[Em]lights on')
  })

  it('pads the text for chords past its end, as in a chord-only line', () => {
    const line = parseLyricLine('[G]    [D]    [Em]')
    expect(line.text.trim()).toBe('')
    expect(line.chords.map((c) => c.at)).toEqual([0, 4, 8])
    expect(formatLyricLine({ ...line, text: '' })).toBe('[G]    [D]    [Em]')
  })
})

describe('plain lyrics', () => {
  it('makes each stanza a section, named by a heading line when there is one', () => {
    const doc = toChartDoc(['[Verse 1]', 'Headlights on the river', 'Calling me home', '', 'Chorus:', 'Oh carry me on', '', 'Untitled stanza', 'still it', '', '', '(Bridge)', 'Slow it down', 'Verse 2', 'Morning'].join('\n'))
    expect(doc.sections.map((s) => [s.kind, s.label, s.lines.length])).toEqual([
      ['verse', 'Verse 1', 2],
      ['chorus', '', 1],
      ['plain', '', 2],
      ['bridge', 'Bridge', 1],
      ['verse', 'Verse 2', 1],
    ])
  })

  it('reads the usual ways of writing a heading', () => {
    expect(headingOf('Pre-Chorus 2')).toEqual({ kind: 'verse', label: 'Pre-Chorus 2' })
    expect(headingOf('  [chorus x2] ')).toEqual({ kind: 'chorus', label: 'Chorus x2' })
    expect(headingOf('Refrain:')).toEqual({ kind: 'chorus', label: 'Refrain' })
    expect(headingOf('Intro')).toEqual({ kind: 'verse', label: 'Intro' })
    expect(headingOf('Verse of the river')).toBeNull()
    expect(headingOf('[G]')).toBeNull()
  })

  it('keeps blank lines and heading-like lines inside a {start_of_…} section', () => {
    const doc = toChartDoc('{sov: Verse 1}\nOne\n\nChorus\n{eov}')
    expect(doc.sections).toHaveLength(1)
    expect(doc.sections[0].lines.map((l) => (l.kind === 'lyrics' ? l.text : l.kind))).toEqual(['One', '', 'Chorus'])
  })
})
