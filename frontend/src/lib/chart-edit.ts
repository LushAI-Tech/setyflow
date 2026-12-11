import {
  type ChartDoc,
  type ChartLine,
  type ChordMark,
  formatLyricLine,
  type LyricLine,
  lyricLine,
  parseLyricLine,
  type Section,
  section,
  type SectionKind,
  toChartDoc,
  toChordPro,
  uid,
} from './chart-doc'
import { parseKey, transposeChord } from './music'

/**
 * New text for a line, keeping each chord over the same letter: chords after
 * the change move with the text, chords on deleted text land where it was.
 */
export function retext(line: LyricLine, text: string): LyricLine {
  const old = line.text
  let prefix = 0
  while (prefix < old.length && prefix < text.length && old[prefix] === text[prefix]) prefix++
  let suffix = 0
  while (suffix < old.length - prefix && suffix < text.length - prefix && old[old.length - 1 - suffix] === text[text.length - 1 - suffix]) suffix++
  const oldEnd = old.length - suffix
  const delta = text.length - old.length
  const chords = line.chords.map((c) => {
    // Typing right before a chord's letter pushes the chord along with it.
    if (c.at < prefix) return c
    if (c.at >= oldEnd) return { ...c, at: c.at + delta }
    return { ...c, at: prefix }
  })
  return { ...line, text, chords }
}

/** Enter at `at`: the text and chords after it go to a new line. */
export function splitLine(line: LyricLine, at: number): [LyricLine, LyricLine] {
  const left: LyricLine = { ...line, text: line.text.slice(0, at), chords: line.chords.filter((c) => c.at < at) }
  const right: LyricLine = {
    id: uid(),
    kind: 'lyrics',
    text: line.text.slice(at),
    chords: line.chords.filter((c) => c.at >= at).map((c) => ({ ...c, at: c.at - at })),
  }
  return [left, right]
}

/** Backspace at the start of `b`: it joins the end of `a`, after any chords past a's text. */
export function joinLines(a: LyricLine, b: LyricLine): LyricLine {
  const end = Math.max(a.text.length, ...a.chords.map((c) => c.at + 1))
  return {
    ...a,
    text: a.text.padEnd(end, ' ') + b.text,
    chords: [...a.chords, ...b.chords.map((c) => ({ ...c, at: c.at + end }))],
  }
}

/** Puts a chord at `at`, replacing one already there. Empty `chord` removes it. */
export function setChord(line: LyricLine, at: number, chord: string, id?: string): LyricLine {
  const others = line.chords.filter((c) => c.id !== id && c.at !== at)
  const name = chord.trim()
  return { ...line, chords: name ? [...others, { id: id ?? uid(), at, chord: name }].sort((a, b) => a.at - b.at) : others }
}

/** Moves a chord to another letter (dropping one already there). */
export function moveChord(line: LyricLine, id: string, at: number): LyricLine {
  const moving = line.chords.find((c) => c.id === id)
  if (!moving || moving.at === at) return line
  return { ...line, chords: [...line.chords.filter((c) => c.id !== id && c.at !== at), { ...moving, at }].sort((a, b) => a.at - b.at) }
}

/** "Verse 3" when the chart has Verse 1 and Verse 2. */
export function nextVerseLabel(doc: ChartDoc): string {
  const numbers = doc.sections.map((s) => /^verse\s+(\d+)$/i.exec(s.label.trim())?.[1]).filter(Boolean).map(Number)
  return `Verse ${numbers.length ? Math.max(...numbers) + 1 : 1}`
}

const MAJOR: [number, string][] = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm']]
const MINOR: [number, string][] = [[0, 'm'], [3, ''], [5, 'm'], [7, 'm'], [8, ''], [10, '']]

/**
 * Chords to offer: the six that belong to the song's key (I ii iii IV V vi,
 * or i III iv v VI VII in a minor key), then the others already in the chart.
 */
export function chordSuggestions(key: string | null | undefined, doc: ChartDoc): string[] {
  const parsed = key ? parseKey(key) : null
  const root = key && parsed ? (parsed.minor ? key.slice(0, -1) : key) : null
  const inKey = root && parsed ? (parsed.minor ? MINOR : MAJOR).map(([semis, quality]) => transposeChord(root, semis, key) + quality) : []
  const used = doc.sections.flatMap((s) => s.lines.flatMap((l) => (l.kind === 'lyrics' ? l.chords.map((c: ChordMark) => c.chord) : [])))
  return [...new Set([...inKey, ...used])]
}

/* ---------------- sections ---------------- */

/** The section types the editor offers, and how each is written. */
export const SECTION_TYPES = ['Verse', 'Chorus', 'Pre-chorus', 'Bridge', 'Intro', 'Outro', 'Instrumental', 'Tag', 'Tab', 'No heading'] as const
export type SectionType = (typeof SECTION_TYPES)[number]

/** Types written as a verse with their name as its heading. */
const NAMED_VERSES: SectionType[] = ['Pre-chorus', 'Intro', 'Outro', 'Instrumental', 'Tag']

export function sectionType(s: Section): SectionType {
  if (s.kind === 'chorus') return 'Chorus'
  if (s.kind === 'bridge') return 'Bridge'
  if (s.kind === 'tab') return 'Tab'
  if (s.kind === 'plain') return 'No heading'
  const label = s.label.trim().toLowerCase()
  return NAMED_VERSES.find((t) => label.startsWith(t.toLowerCase())) ?? 'Verse'
}

/** A new, empty section of a type ("Verse" numbers itself). */
export function newSection(doc: ChartDoc, type: SectionType): Section {
  const [kind, label] = typeParts(doc, type, null)
  return section(kind, label)
}

function typeParts(doc: ChartDoc, type: SectionType, current: Section | null): [SectionKind, string] {
  switch (type) {
    case 'Verse':
      return ['verse', current && /^verse\b/i.test(current.label.trim()) ? current.label : nextVerseLabel(doc)]
    case 'Chorus':
      return ['chorus', '']
    case 'Bridge':
      return ['bridge', 'Bridge']
    case 'Tab':
      return ['tab', '']
    case 'No heading':
      return ['plain', '']
    default:
      return ['verse', type]
  }
}

/** Changes a section's type. Tab lines keep chords inline as text, and get them back the other way. */
export function setSectionType(doc: ChartDoc, s: Section, type: SectionType): Section {
  const [kind, label] = typeParts(doc, type, s)
  const lines =
    kind === 'tab' && s.kind !== 'tab'
      ? s.lines.map((l) => (l.kind === 'lyrics' ? lyricLine(formatLyricLine(l)) : l))
      : kind !== 'tab' && s.kind === 'tab'
        ? s.lines.map((l) => (l.kind === 'lyrics' ? parseLyricLine(l.text) : l))
        : s.lines
  return { ...s, kind, label, lines }
}

/** The same section again, with new ids (a repeated chorus). */
export function copySection(s: Section): Section {
  return {
    ...s,
    id: uid(),
    lines: s.lines.map((l) => (l.kind === 'lyrics' ? { ...l, id: uid(), chords: l.chords.map((c) => ({ ...c, id: uid() })) } : { ...l, id: uid() })),
  }
}

export const sectionIsEmpty = (s: Section) => s.lines.every((l) => l.kind === 'lyrics' && !l.text.trim() && !l.chords.length)

/** Moves the section at `from` up (-1) or down (+1). */
export function moveSection(doc: ChartDoc, id: string, by: -1 | 1): ChartDoc {
  const from = doc.sections.findIndex((s) => s.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= doc.sections.length) return doc
  const sections = [...doc.sections]
  ;[sections[from], sections[to]] = [sections[to], sections[from]]
  return { sections }
}

/** Puts sections after the one with `afterId` (or at the start, for null). */
export function insertSections(doc: ChartDoc, afterId: string | null, added: Section[]): ChartDoc {
  const at = afterId ? doc.sections.findIndex((s) => s.id === afterId) + 1 : 0
  return { sections: [...doc.sections.slice(0, at), ...added, ...doc.sections.slice(at)] }
}

export const updateSection = (doc: ChartDoc, id: string, fn: (s: Section) => Section): ChartDoc => ({
  sections: doc.sections.map((s) => (s.id === id ? fn(s) : s)),
})

export const removeSection = (doc: ChartDoc, id: string): ChartDoc => ({ sections: doc.sections.filter((s) => s.id !== id) })

/** Replaces the line `lineId` in its section with `lines` (none removes it). */
export function replaceLine(doc: ChartDoc, lineId: string, lines: ChartLine[]): ChartDoc {
  return {
    sections: doc.sections.map((s) => {
      const i = s.lines.findIndex((l) => l.id === lineId)
      return i < 0 ? s : { ...s, lines: [...s.lines.slice(0, i), ...lines, ...s.lines.slice(i + 1)] }
    }),
  }
}

/* ---------------- copy and cut ---------------- */

/** Chords on the text from `start` to `end` (and past the end, when the selection reaches it). */
const inRange = (line: LyricLine, start: number, end: number) => (c: ChordMark) =>
  c.at >= start && (c.at < end || end >= line.text.length)

/** The part of a line from `start` to `end`, with the chords over it. */
export function sliceLine(line: LyricLine, start: number, end: number): LyricLine {
  return {
    ...line,
    text: line.text.slice(start, end),
    chords: line.chords.filter(inRange(line, start, end)).map((c) => ({ ...c, at: c.at - start })),
  }
}

/** The line with `start` to `end` cut out, its chords with it. */
export function cutLine(line: LyricLine, start: number, end: number): LyricLine {
  const cut = inRange(line, start, end)
  return {
    ...line,
    text: line.text.slice(0, start) + line.text.slice(end),
    chords: line.chords.filter((c) => !cut(c)).map((c) => (c.at >= end ? { ...c, at: c.at - (end - start) } : c)),
  }
}

/* ---------------- pasting ---------------- */

export type Caret = { id: string; at: number }

/**
 * Pastes text into a lyric line, replacing \`start\`–\`end\`. A single stanza of
 * words (with or without [chords]) goes in as lines; anything with sections in
 * it (several stanzas, heading lines, {start_of_…}) goes in as sections after
 * this one, taking the place of this section if it was still empty.
 */
export type Pasted = { doc: ChartDoc; caret: Caret | null; /** How many sections went in (0: it went in as lines). */ sections: number }

export function pasteText(doc: ChartDoc, sectionId: string, line: LyricLine, text: string, start: number, end: number): Pasted {
  const parsed = toChartDoc(text).sections
  const onlyLines = parsed.length === 1 && parsed[0].kind === 'plain' && parsed[0].lines.every((l) => l.kind === 'lyrics')
  if (!parsed.length) return { doc, caret: null, sections: 0 }

  if (!onlyLines) {
    const here = doc.sections.find((s) => s.id === sectionId)
    let next = insertSections(doc, sectionId, parsed)
    if (here && sectionIsEmpty(here)) next = removeSection(next, sectionId)
    const first = parsed[0].kind === 'tab' ? undefined : parsed[0].lines.find((l) => l.kind === 'lyrics')
    return { doc: next, caret: first ? { id: first.id, at: 0 } : null, sections: parsed.length }
  }

  const pasted = parsed[0].lines as LyricLine[]
  const [before, after] = splitLine(cutLine(line, start, end), start)
  const lines = [...pasted]
  lines[0] = joinLines({ ...before }, lines[0])
  const last = lines.length - 1
  const at = lines[last].text.length
  lines[last] = joinLines(lines[last], after)
  // The first line keeps this line's id, so the caret and React keep track of it.
  lines[0] = { ...lines[0], id: line.id }
  return { doc: replaceLine(doc, line.id, lines), caret: { id: lines[last].id, at }, sections: 0 }
}

/* ---------------- several lines at once ---------------- */

/** Every line you can select, in reading order (tab sections are edited as text). */
export function lineOrder(doc: ChartDoc): { sectionId: string; line: ChartLine }[] {
  return doc.sections.filter((s) => s.kind !== 'tab').flatMap((s) => s.lines.map((line) => ({ sectionId: s.id, line })))
}

/** The ids of the lines from \`anchor\` to \`focus\`, whichever comes first. */
export function linesBetween(doc: ChartDoc, anchor: string, focus: string): string[] {
  const ids = lineOrder(doc).map((l) => l.line.id)
  const a = ids.indexOf(anchor)
  const b = ids.indexOf(focus)
  if (a < 0 || b < 0) return []
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1)
}

const formatLine = (l: ChartLine) => (l.kind === 'lyrics' ? formatLyricLine(l) : l.kind === 'cue' ? `{c: ${l.text}}` : l.text)

/**
 * The selected lines as ChordPro: just the lines when they're all in one
 * section (so they paste in as lines), with their sections around them when
 * they span several (so they paste in as sections).
 */
export function copyLines(doc: ChartDoc, ids: string[]): string {
  const chosen = new Set(ids)
  const parts = doc.sections
    .map((s) => ({ ...s, lines: s.lines.filter((l) => chosen.has(l.id)) }))
    .filter((s) => s.lines.length)
  if (parts.length === 1) return parts[0].lines.map(formatLine).join('\n')
  return toChordPro({ sections: parts })
}

/** Deletes lines. A section losing all its lines goes with them. */
export function deleteLines(doc: ChartDoc, ids: string[]): ChartDoc {
  const chosen = new Set(ids)
  return {
    sections: doc.sections
      .map((s) => {
        if (s.kind === 'tab') return s
        const lines = s.lines.filter((l) => !chosen.has(l.id))
        return lines.length === s.lines.length ? s : lines.length ? { ...s, lines } : null
      })
      .filter((s): s is Section => s !== null),
  }
}

/** Replaces the selected lines with what's pasted, where the first of them was. */
export function pasteOverLines(doc: ChartDoc, ids: string[], text: string): Pasted {
  const first = lineOrder(doc).find((l) => l.line.id === ids[0])
  if (!first) return { doc, caret: null, sections: 0 }
  const blank = lyricLine()
  const cleared = deleteLines(replaceLine(doc, ids[0], [blank]), ids.slice(1))
  return pasteText(cleared, first.sectionId, blank, text, 0, 0)
}
