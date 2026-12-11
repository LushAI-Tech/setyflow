/**
 * A ChordPro chart as the Chart Editor edits it: sections of lines, each
 * lyric line with its chords at character offsets. `toChartDoc` reads
 * ChordPro and `toChordPro` writes it back; anything the editor doesn't
 * understand (unknown directives, `#` comments) is kept as a raw line and
 * written back as it was.
 */

export type SectionKind = 'verse' | 'chorus' | 'bridge' | 'tab' | 'plain'

export type ChordMark = { id: string; at: number; chord: string }

export type LyricLine = { id: string; kind: 'lyrics'; text: string; chords: ChordMark[] }
export type CueLine = { id: string; kind: 'cue'; text: string }
export type RawLine = { id: string; kind: 'raw'; text: string }
export type ChartLine = LyricLine | CueLine | RawLine

export type Section = { id: string; kind: SectionKind; label: string; lines: ChartLine[] }

export type ChartDoc = { sections: Section[] }

let counter = 0
/** A key for React and for finding things again after an edit. */
export const uid = () => `c${(++counter).toString(36)}`

export const lyricLine = (text = '', chords: ChordMark[] = []): LyricLine => ({ id: uid(), kind: 'lyrics', text, chords })
export const cueLine = (text = ''): CueLine => ({ id: uid(), kind: 'cue', text })
export const section = (kind: SectionKind, label = '', lines: ChartLine[] = [lyricLine()]): Section => ({ id: uid(), kind, label, lines })

const DIRECTIVE = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i
const START: Record<string, Exclude<SectionKind, 'plain'>> = {
  start_of_chorus: 'chorus',
  soc: 'chorus',
  start_of_verse: 'verse',
  sov: 'verse',
  start_of_bridge: 'bridge',
  sob: 'bridge',
  start_of_tab: 'tab',
  sot: 'tab',
}
const END = new Set(['end_of_chorus', 'eoc', 'end_of_verse', 'eov', 'end_of_bridge', 'eob', 'end_of_tab', 'eot'])
const CUE = new Set(['comment', 'c', 'ci', 'comment_italic'])

/**
 * A heading on a line of its own, as lyrics sites and plain-text charts write
 * them: `Verse 1`, `Chorus:`, `[Chorus]`, `(Bridge)`, `Pre-Chorus 2`, `Chorus x2`.
 */
const HEADING =
  /^\s*[[(]?\s*((?:pre[- ]?chorus|post[- ]?chorus|verse|chorus|refrain|bridge|intro|outro|instrumental|interlude|tag|hook|coda|ending|solo|breakdown)(?:\s*\d+)?(?:\s*[x×]\s*\d+)?)\s*[\])]?\s*:?\s*$/i

/** The section a heading line starts, or null for an ordinary line. */
export function headingOf(line: string): { kind: SectionKind; label: string } | null {
  const match = HEADING.exec(line)
  if (!match) return null
  const text = match[1].replace(/\s+/g, ' ')
  const label = text[0].toUpperCase() + text.slice(1)
  if (/^(chorus|refrain)/i.test(text)) return { kind: 'chorus', label: /^chorus$/i.test(text) ? '' : label }
  if (/^bridge/i.test(text)) return { kind: 'bridge', label }
  return { kind: 'verse', label }
}

/** `[G]Head[Em]lights` → text `Headlights`, chords G at 0 and Em at 4. */
export function parseLyricLine(source: string): LyricLine {
  const chords: ChordMark[] = []
  let text = ''
  let last = 0
  const re = /\[([^\]]*)\]/g
  for (let m = re.exec(source); m; m = re.exec(source)) {
    text += source.slice(last, m.index)
    chords.push({ id: uid(), at: text.length, chord: m[1] })
    last = m.index + m[0].length
  }
  text += source.slice(last)
  return lyricLine(text, chords)
}

/** The other way: chords back in brackets, the text padded for chords past its end. */
export function formatLyricLine(line: LyricLine): string {
  const sorted = [...line.chords].sort((a, b) => a.at - b.at)
  const end = Math.max(line.text.length, ...sorted.map((c) => c.at))
  const text = line.text.padEnd(end, ' ')
  let out = ''
  let last = 0
  for (const c of sorted) {
    out += text.slice(last, c.at) + `[${c.chord}]`
    last = c.at
  }
  return (out + text.slice(last)).trimEnd()
}

const isBlank = (line: ChartLine) => line.kind === 'lyrics' && line.text.trim() === '' && line.chords.length === 0

/** Blank lines at either end of a section are just spacing between sections. */
function trimBlank(lines: ChartLine[]): ChartLine[] {
  let start = 0
  let end = lines.length
  while (start < end && isBlank(lines[start])) start++
  while (end > start && isBlank(lines[end - 1])) end--
  return lines.slice(start, end)
}

/**
 * Reads ChordPro, and plain lyrics too: outside {start_of_…} sections, a blank
 * line ends a stanza (so each becomes its own section) and a heading line
 * (`Verse 1`, `[Chorus]`) starts a section named after it.
 */
export function toChartDoc(source: string): ChartDoc {
  const sections: Section[] = []
  let current: Section = section('plain', '', [])
  // Started by a heading line rather than a {start_of_…}: it ends at a blank line.
  let fromHeading = false
  const flush = () => {
    current.lines = trimBlank(current.lines)
    // A section between markers with nothing in it is only spacing, unless it's named.
    if (current.lines.length || current.kind !== 'plain') {
      if (!current.lines.length) current.lines = [lyricLine()]
      sections.push(current)
    }
  }

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (line.trimStart().startsWith('#')) {
      current.lines.push({ id: uid(), kind: 'raw', text: line })
      continue
    }
    const directive = DIRECTIVE.exec(line.trim())
    if (directive) {
      const name = directive[1].toLowerCase()
      const value = directive[2] ?? ''
      if (START[name]) {
        flush()
        current = section(START[name], value, [])
        fromHeading = false
      } else if (END.has(name)) {
        flush()
        current = section('plain', '', [])
        fromHeading = false
      } else if (CUE.has(name)) {
        current.lines.push(cueLine(value))
      } else {
        current.lines.push({ id: uid(), kind: 'raw', text: line.trim() })
      }
      continue
    }
    const loose = current.kind === 'plain' || fromHeading
    if (loose && line.trim() === '') {
      // The end of a stanza: what follows is a section of its own.
      if (current.lines.some((l) => !isBlank(l))) {
        flush()
        current = section('plain', '', [])
        fromHeading = false
      }
      continue
    }
    const heading = loose ? headingOf(line) : null
    if (heading) {
      flush()
      current = section(heading.kind, heading.label, [])
      fromHeading = true
      continue
    }
    current.lines.push(current.kind === 'tab' ? lyricLine(line) : parseLyricLine(line))
  }
  flush()
  return { sections }
}

const MARKER: Record<Exclude<SectionKind, 'plain'>, string> = { verse: 'verse', chorus: 'chorus', bridge: 'bridge', tab: 'tab' }

export function toChordPro(doc: ChartDoc): string {
  const blocks = doc.sections.map((s) => {
    const lines = s.lines.map((l) => (l.kind === 'cue' ? `{c: ${l.text}}` : l.kind === 'raw' ? l.text : s.kind === 'tab' ? l.text : formatLyricLine(l)))
    while (lines.length && lines[lines.length - 1] === '') lines.pop()
    if (s.kind === 'plain') return lines.join('\n')
    const name = MARKER[s.kind]
    return [`{start_of_${name}${s.label.trim() ? `: ${s.label.trim()}` : ''}}`, ...lines, `{end_of_${name}}`].join('\n')
  })
  return blocks.filter((b) => b !== '').join('\n\n') + '\n'
}

/** Whether a chart has anything in it worth saving. */
export const isEmptyDoc = (doc: ChartDoc) => doc.sections.every((s) => s.lines.every(isBlank))
