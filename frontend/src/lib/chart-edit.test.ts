import { describe, expect, it } from 'vitest'
import { formatLyricLine, type LyricLine, parseLyricLine, section, toChartDoc, toChordPro } from './chart-doc'
import {
  chordSuggestions,
  copyLines,
  copySection,
  cutLine,
  deleteLines,
  insertSections,
  joinLines,
  linesBetween,
  moveChord,
  moveSection,
  newSection,
  pasteOverLines,
  pasteText,
  nextVerseLabel,
  retext,
  sectionType,
  setChord,
  setSectionType,
  sliceLine,
  splitLine,
} from './chart-edit'

const at = (line: { chords: { at: number; chord: string }[] }) => line.chords.map((c) => `${c.chord}@${c.at}`)

describe('retext', () => {
  const line = parseLyricLine('[G]Headlights on the [Em]river')

  it('moves chords after a change along with the text', () => {
    expect(at(retext(line, 'Headlights all on the river'))).toEqual(['G@0', 'Em@22'])
  })

  it('pushes a chord along when typing right before its letter', () => {
    expect(at(retext(line, 'Headlights on the big river'))).toEqual(['G@0', 'Em@22'])
  })

  it('lands chords on deleted text where it was', () => {
    expect(at(retext(line, 'Headlights'))).toEqual(['G@0', 'Em@10'])
  })
})

describe('splitLine and joinLines', () => {
  const line = parseLyricLine('[G]Headlights on the [Em]river')

  it('splits with each chord going with its text', () => {
    const [a, b] = splitLine(line, 11)
    expect([a.text, at(a)]).toEqual(['Headlights ', ['G@0']])
    expect([b.text, at(b)]).toEqual(['on the river', ['Em@7']])
    expect(b.id).not.toBe(a.id)
  })

  it('joins back to the same line', () => {
    const [a, b] = splitLine(line, 11)
    const joined = joinLines(a, b)
    expect([joined.text, at(joined)]).toEqual(['Headlights on the river', ['G@0', 'Em@18']])
  })

  it('joins after chords that are past the end of the first line', () => {
    const joined = joinLines(parseLyricLine('Hi [D]'), parseLyricLine('[A]there'))
    expect([joined.text, at(joined)]).toEqual(['Hi  there', ['D@3', 'A@4']])
  })
})

describe('chords', () => {
  const line = parseLyricLine('[G]Headlights')

  it('adds, replaces and removes a chord at a letter', () => {
    expect(at(setChord(line, 4, 'Em'))).toEqual(['G@0', 'Em@4'])
    expect(at(setChord(line, 0, 'C'))).toEqual(['C@0'])
    expect(at(setChord(line, 0, ''))).toEqual([])
    expect(at(setChord(line, 3, 'D', line.chords[0].id))).toEqual(['D@3'])
  })

  it('moves a chord, replacing one where it lands', () => {
    const two = setChord(line, 4, 'Em')
    expect(at(moveChord(two, two.chords[0].id, 6))).toEqual(['Em@4', 'G@6'])
    expect(at(moveChord(two, two.chords[0].id, 4))).toEqual(['G@4'])
  })

  it('suggests the chords of the key, then the ones in use', () => {
    const doc = toChartDoc('[G]One [Bb]two [Em]three')
    expect(chordSuggestions('G', doc)).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'Bb'])
    expect(chordSuggestions('Am', { sections: [] })).toEqual(['Am', 'C', 'Dm', 'Em', 'F', 'G'])
    expect(chordSuggestions('F', { sections: [] })).toEqual(['F', 'Gm', 'Am', 'Bb', 'C', 'Dm'])
    expect(chordSuggestions(null, doc)).toEqual(['G', 'Bb', 'Em'])
  })
})

it('numbers the next verse', () => {
  expect(nextVerseLabel({ sections: [] })).toBe('Verse 1')
  expect(nextVerseLabel({ sections: [section('verse', 'Verse 1'), section('chorus'), section('verse', 'Verse 2')] })).toBe('Verse 3')
})

describe('sections', () => {
  const doc = toChartDoc('{sov: Verse 1}\n[G]One\n{eov}\n{soc}\n[C]Two\n{eoc}')

  it('tells the type of a section, and adds new ones', () => {
    expect(doc.sections.map(sectionType)).toEqual(['Verse', 'Chorus'])
    expect(sectionType(section('verse', 'Pre-chorus'))).toBe('Pre-chorus')
    expect(newSection(doc, 'Verse').label).toBe('Verse 2')
    expect([newSection(doc, 'Intro').kind, newSection(doc, 'Intro').label]).toEqual(['verse', 'Intro'])
  })

  it('changes type, keeping chords through a tab', () => {
    const tab = setSectionType(doc, doc.sections[0], 'Tab')
    expect(tab.lines[0]).toMatchObject({ text: '[G]One', chords: [] })
    const back = setSectionType(doc, tab, 'Verse')
    expect(back.lines[0]).toMatchObject({ text: 'One', chords: [{ at: 0, chord: 'G' }] })
    expect(back.label).toBe('Verse 2')
  })

  it('copies with new ids, moves and inserts', () => {
    const copy = copySection(doc.sections[1])
    expect(copy.id).not.toBe(doc.sections[1].id)
    expect(copy.lines[0].id).not.toBe(doc.sections[1].lines[0].id)
    const withCopy = insertSections(doc, doc.sections[1].id, [copy])
    expect(withCopy.sections.map((s) => s.id)).toEqual([doc.sections[0].id, doc.sections[1].id, copy.id])
    expect(moveSection(withCopy, copy.id, -1).sections[1].id).toBe(copy.id)
    expect(moveSection(withCopy, copy.id, 1)).toBe(withCopy)
  })
})

describe('copy and cut within a line', () => {
  const line = parseLyricLine('[G]Headlights on the [Em]river [D]')

  it('copies the chords over the selected words', () => {
    expect(formatLyricLine(sliceLine(line, 0, 10))).toBe('[G]Headlights')
    expect(formatLyricLine(sliceLine(line, 11, 24))).toBe('on the [Em]river [D]')
    expect(sliceLine(line, 3, 9).chords).toEqual([])
  })

  it('cuts the words and their chords, moving later chords back', () => {
    const cut = cutLine(line, 0, 11)
    expect(formatLyricLine(cut)).toBe('on the [Em]river [D]')
    expect(formatLyricLine(cutLine(line, 11, 24))).toBe('[G]Headlights')
  })
})

describe('pasting', () => {
  const start = () => toChartDoc('{sov: Verse 1}\n[G]Headlights on the river\n{eov}')

  it('puts one stanza of words in as lines, chords and all', () => {
    const doc = start()
    const line = doc.sections[0].lines[0] as LyricLine
    const { doc: after, caret } = pasteText(doc, doc.sections[0].id, line, 'big [C]wide\n[D]open', 18, 18)
    expect(toChordPro(after)).toBe('{start_of_verse: Verse 1}\n[G]Headlights on the big [C]wide\n[D]openriver\n{end_of_verse}\n')
    expect(caret).toMatchObject({ at: 4 })
  })

  it('puts a whole song in as sections, not all under one heading', () => {
    const doc = { sections: [section('plain')] }
    const line = doc.sections[0].lines[0] as LyricLine
    const { doc: after } = pasteText(doc, doc.sections[0].id, line, 'Verse 1\nOne\nTwo\n\nChorus\nThree\n\nFour', 0, 0)
    expect(after.sections.map((s) => [s.kind, s.label, s.lines.length])).toEqual([
      ['verse', 'Verse 1', 2],
      ['chorus', '', 1],
      ['plain', '', 1],
    ])
  })
})

describe('several lines at once', () => {
  const doc = toChartDoc('{sov: Verse 1}\n[G]One\nTwo\n{eov}\n{soc}\n[C]Three\n{c: Build}\n{eoc}')
  const [v, c] = doc.sections
  const ids = (from: number, to: number) => linesBetween(doc, [...v.lines, ...c.lines][from].id, [...v.lines, ...c.lines][to].id)

  it('selects either way round', () => {
    expect(ids(3, 1)).toEqual(ids(1, 3))
    expect(ids(1, 3)).toHaveLength(3)
  })

  it('copies lines in one section as lines, across sections as sections', () => {
    expect(copyLines(doc, ids(0, 1))).toBe('[G]One\nTwo')
    expect(copyLines(doc, ids(1, 3))).toBe('{start_of_verse: Verse 1}\nTwo\n{end_of_verse}\n\n{start_of_chorus}\n[C]Three\n{c: Build}\n{end_of_chorus}\n')
  })

  it('deletes lines, and sections left with none', () => {
    expect(toChordPro(deleteLines(doc, ids(1, 3)))).toBe('{start_of_verse: Verse 1}\n[G]One\n{end_of_verse}\n')
  })

  it('pastes over the selection where it started', () => {
    const { doc: after } = pasteOverLines(doc, ids(1, 2), '[E]New')
    expect(toChordPro(after)).toBe('{start_of_verse: Verse 1}\n[G]One\n[E]New\n{end_of_verse}\n\n{start_of_chorus}\n{c: Build}\n{end_of_chorus}\n')
  })
})
