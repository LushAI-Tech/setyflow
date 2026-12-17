/**
 * Keys, chords and durations. Keys are stored as text like `C`, `F#`, `Bb`,
 * `Am`, `C#m` (the backend's `MUSICAL_KEY_PATTERN`).
 */

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/** Keys whose scales are written with flats. Everything else uses sharps. */
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'])

export const KEY_PATTERN = /^[A-G](#|b)?m?$/

/** Every key, for pickers: majors then minors, in the usual spelling. */
/**
 * Time signatures for pickers, most common first: 4/4, 2/4 and 3/4, then the
 * rest roughly by how often songs use them.
 */
export const TIME_SIGNATURES = ['4/4', '2/4', '3/4', '6/8', '2/2', '12/8', '5/4', '7/8', '9/8', '6/4', '5/8', '7/4', '3/8', '3/2']

/**
 * The time signatures to offer for a song: the common list, plus the song's
 * own if it's something else (an import or an older entry), so editing never drops it.
 */
export function timeSignatureOptions(current: string): string[] {
  return current && !TIME_SIGNATURES.includes(current) ? [...TIME_SIGNATURES, current] : TIME_SIGNATURES
}

export const ALL_KEYS = [
  ...['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  ...['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'],
]

/** 0–11 for a note name (`C`, `F#`, `Bb`), or null. */
export function noteIndex(note: string): number | null {
  const base = 'C D EF G A B'.indexOf(note[0])
  if (base < 0 || note.length > 2) return null
  const accidental = note[1]
  if (accidental === undefined) return base
  if (accidental === '#') return (base + 1) % 12
  if (accidental === 'b') return (base + 11) % 12
  return null
}

export function parseKey(key: string): { root: number; minor: boolean } | null {
  if (!KEY_PATTERN.test(key)) return null
  const minor = key.endsWith('m')
  const root = noteIndex(minor ? key.slice(0, -1) : key)
  return root === null ? null : { root, minor }
}

/** Semitones to go from one key to another, in -5…+6 (the shortest way). */
export function semitonesBetween(from: string, to: string): number {
  const a = parseKey(from)
  const b = parseKey(to)
  if (!a || !b) return 0
  const diff = (((b.root - a.root) % 12) + 12) % 12
  return diff > 6 ? diff - 12 : diff
}

const prefersFlats = (key: string | null | undefined) => (key ? FLAT_KEYS.has(key) : false)

function spell(index: number, flats: boolean): string {
  return (flats ? FLATS : SHARPS)[((index % 12) + 12) % 12]
}

/** Transposes a key by semitones, spelled the conventional way (`Bb`, not `A#`). */
export function transposeKey(key: string, semitones: number): string {
  const parsed = parseKey(key)
  if (!parsed) return key
  const root = (((parsed.root + semitones) % 12) + 12) % 12
  // The picker's spelling: Db, Eb, F#, Ab, Bb; C#m, Ebm, F#m, G#m, Bbm.
  return ALL_KEYS.find((k) => {
    const p = parseKey(k)!
    return p.root === root && p.minor === parsed.minor
  })!
}

const CHORD = /^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/

/**
 * Transposes a chord symbol (`F#m7`, `Bb/D`, `Csus4`). `targetKey` decides
 * sharps vs flats. Anything that isn't a chord (`N.C.`, `x2`) is unchanged.
 */
export function transposeChord(chord: string, semitones: number, targetKey?: string | null): string {
  const match = CHORD.exec(chord.trim())
  if (!match || semitones % 12 === 0) return chord
  const [, root, quality, bass] = match
  const flats = targetKey ? prefersFlats(targetKey) : root.includes('b')
  const move = (note: string) => spell(noteIndex(note)! + semitones, flats)
  return move(root) + quality + (bass ? `/${move(bass)}` : '')
}

/* ---------------- ChordPro ---------------- */

/** A run of lyrics with the chord played at its start (if any). */
export type ChordSegment = { chord: string | null; text: string }

export type ChartLine =
  | { kind: 'lyrics'; segments: ChordSegment[] }
  | { kind: 'comment'; text: string }
  | { kind: 'section'; label: string }
  | { kind: 'empty' }

export type ChartBlock = { kind: 'verse' | 'chorus' | 'bridge' | 'tab' | 'plain'; label?: string; lines: ChartLine[] }

export type Chart = { title?: string; subtitle?: string; key?: string; blocks: ChartBlock[] }

const DIRECTIVE = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i

const START: Record<string, ChartBlock['kind']> = {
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

function parseLyrics(line: string, semitones: number, targetKey?: string | null): ChordSegment[] {
  const segments: ChordSegment[] = []
  const re = /\[([^\]]*)\]/g
  let last = 0
  let chord: string | null = null
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > last || chord !== null) segments.push({ chord, text: line.slice(last, m.index) })
    chord = transposeChord(m[1], semitones, targetKey)
    last = m.index + m[0].length
  }
  segments.push({ chord, text: line.slice(last) })
  return segments.filter((s, i) => i === 0 || s.chord !== null || s.text !== '')
}

/**
 * Parses ChordPro (`[Am]lyrics`, `{title: …}`, `{soc}`…`{eoc}`, `{c: …}`,
 * `# comments`), transposing chords by `semitones`. Unknown directives are
 * ignored so charts from other apps still render.
 */
export function parseChordPro(source: string, semitones = 0, targetKey?: string | null): Chart {
  const chart: Chart = { blocks: [] }
  let block: ChartBlock = { kind: 'plain', lines: [] }
  const flush = () => {
    if (block.lines.some((l) => l.kind !== 'empty') || block.label) chart.blocks.push(block)
  }

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (line.startsWith('#')) continue

    const directive = DIRECTIVE.exec(line.trim())
    if (directive) {
      const name = directive[1].toLowerCase()
      const value = directive[2] ?? ''
      if (name === 'title' || name === 't') chart.title = value
      else if (name === 'subtitle' || name === 'st' || name === 'artist') chart.subtitle = value
      else if (name === 'key') chart.key = value
      else if (name === 'comment' || name === 'c' || name === 'ci' || name === 'comment_italic') {
        block.lines.push({ kind: 'comment', text: value })
      } else if (START[name]) {
        flush()
        block = { kind: START[name], label: value || undefined, lines: [] }
      } else if (END.has(name)) {
        flush()
        block = { kind: 'plain', lines: [] }
      }
      continue
    }

    if (line.trim() === '') {
      block.lines.push({ kind: 'empty' })
    } else if (block.kind === 'tab') {
      block.lines.push({ kind: 'lyrics', segments: [{ chord: null, text: line }] })
    } else {
      block.lines.push({ kind: 'lyrics', segments: parseLyrics(line, semitones, targetKey) })
    }
  }
  flush()
  return chart
}

/**
 * Splits a lyric line into words, so it can wrap between them. A word keeps its
 * trailing space, and stays whole when a chord falls inside it (`dam[G]chhan`).
 * Short words under a long chord stay together, so the chord doesn't push them apart.
 */
export function chartWords(segments: ChordSegment[]): ChordSegment[][] {
  const words: ChordSegment[][] = []
  let open = false
  for (const { chord, text } of segments) {
    // About how many letters fit under the chord: it's smaller than the lyrics but
    // bold, with wide letters and a gap after it.
    const room = chord ? Math.ceil(chord.length * 1.1) + 2 : 0
    const pieces: string[] = []
    for (const part of text.match(/\s*\S+\s*|\s+/g) ?? ['']) {
      if (pieces.length === 1 && pieces[0].length < room) pieces[0] += part
      else pieces.push(part)
    }
    pieces.forEach((piece, i) => {
      const segment = { chord: i === 0 ? chord : null, text: piece }
      if (open && !/^\s/.test(piece)) words[words.length - 1].push(segment)
      else words.push([segment])
      open = /\S$/.test(piece)
    })
  }
  return words
}

/* ---------------- durations ---------------- */

/** `245` → `4:05`; `3725` → `1:02:05`. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '–'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const ss = String(s).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** `3725` → `1 h 2 min`; `540` → `9 min`. For totals. */
export function formatLength(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

/**
 * Reads `4:05`, `1:02:05`, `245` (seconds) or `4m`/`4 min`; `''` → null.
 * Returns `undefined` when it can't be read.
 */
export function parseDuration(input: string): number | null | undefined {
  const value = input.trim()
  if (value === '') return null
  const minutesOnly = /^(\d+)\s*m(in)?$/i.exec(value)
  if (minutesOnly) return Number(minutesOnly[1]) * 60
  if (/^\d+$/.test(value)) return Number(value)
  const parts = value.split(':')
  if (parts.length > 3 || !parts.every((p) => /^\d+$/.test(p))) return undefined
  const nums = parts.map(Number)
  if (nums.slice(1).some((n) => n >= 60)) return undefined
  return nums.reduce((total, n) => total * 60 + n, 0)
}
