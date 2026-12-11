import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ClipboardEvent, KeyboardEvent, PointerEvent } from 'react'
import { formatLyricLine, type LyricLine } from '../../lib/chart-doc'
import { cutLine, moveChord, retext, setChord, sliceLine } from '../../lib/chart-edit'

export type LineKeys = {
  /** Enter, with the caret at `at`. */
  onEnter: (at: number) => void
  /** Backspace with the caret at the very start. */
  onBackspaceAtStart: () => void
  /** ↑ or ↓, keeping the caret's column. */
  onArrow: (direction: -1 | 1, column: number) => void
  /** Shift+↑ or Shift+↓: select whole lines from this one. */
  onSelectLines: (direction: -1 | 1) => void
  /** Text with several lines or chords in it: the editor splits it into lines. */
  onPaste: (text: string, start: number, end: number) => void
  /** Put the caret here after the next change. */
  onCaret: (at: number) => void
}

/**
 * One lyric line as it shows in the chart: chords in a lane above the words.
 * Click the lane above a letter to put a chord there; click a chord to change
 * it, or drag it sideways to move it.
 */
export function LyricLineEditor({
  line,
  suggestions,
  placeholder,
  onChange,
  inputRef,
  keys,
}: {
  line: LyricLine
  suggestions: string[]
  placeholder?: string
  /** `typing` merges keystrokes on this line into one undo step. */
  onChange: (line: LyricLine, typing?: boolean) => void
  inputRef: (el: HTMLInputElement | null) => void
  keys: LineKeys
}) {
  const lane = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const [charWidth, setCharWidth] = useState(10)
  const [hover, setHover] = useState<number | null>(null)
  const [editing, setEditing] = useState<{ at: number; id?: string; value: string } | null>(null)
  const [drag, setDrag] = useState<{ id: string; from: number; startX: number; at: number; moved: boolean } | null>(null)

  // Chords sit on letters, so measure a letter of this (monospace) font.
  useLayoutEffect(() => {
    if (probe.current) setCharWidth(probe.current.getBoundingClientRect().width / 10 || 10)
  }, [])

  const end = Math.max(line.text.length, ...line.chords.map((c) => c.at + c.chord.length))
  // Room past the words for chords at the end, and for a whole line of chords.
  const columns = Math.max(end + 8, 28)
  const columnAt = (clientX: number) => {
    const left = lane.current?.getBoundingClientRect().left ?? 0
    return Math.min(Math.max(Math.floor((clientX - left) / charWidth), 0), columns - 1)
  }

  // The spot above the letter the chord goes on, on screen, for placing the chord box.
  const editingAt = editing?.at ?? 0
  const pickerAnchor = useCallback(() => {
    const r = lane.current?.getBoundingClientRect() ?? { left: 0, top: 0, bottom: 0 }
    return { left: r.left + editingAt * charWidth, top: r.top, bottom: r.bottom }
  }, [editingAt, charWidth])

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const el = e.currentTarget
    const start = el.selectionStart ?? 0
    const collapsed = start === el.selectionEnd
    if (e.key === 'Enter') {
      e.preventDefault()
      keys.onEnter(start)
    } else if (e.key === 'Backspace' && collapsed && start === 0) {
      e.preventDefault()
      keys.onBackspaceAtStart()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (e.shiftKey) keys.onSelectLines(e.key === 'ArrowUp' ? -1 : 1)
      else keys.onArrow(e.key === 'ArrowUp' ? -1 : 1, start)
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData('text/plain')
    // Plain words paste as usual; lines and chords go through the editor.
    if (!/[\n[{]/.test(text)) return
    e.preventDefault()
    keys.onPaste(text, e.currentTarget.selectionStart ?? 0, e.currentTarget.selectionEnd ?? 0)
  }

  /** Copies (or cuts) the selected words with the chords over them, as ChordPro. */
  function copy(e: ClipboardEvent<HTMLInputElement>, cut: boolean) {
    const start = e.currentTarget.selectionStart ?? 0
    const stop = e.currentTarget.selectionEnd ?? 0
    if (start === stop) return
    const part = sliceLine(line, start, stop)
    // No chords on it: the browser's own copy is the same.
    if (!part.chords.length) return
    e.preventDefault()
    e.clipboardData.setData('text/plain', formatLyricLine(part))
    if (cut) {
      onChange(cutLine(line, start, stop))
      keys.onCaret(start)
    }
  }

  function chordDown(e: PointerEvent<HTMLButtonElement>, id: string, at: number) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id, from: at, startX: e.clientX, at, moved: false })
  }
  function chordMove(e: PointerEvent<HTMLButtonElement>) {
    if (!drag) return
    const moved = drag.moved || Math.abs(e.clientX - drag.startX) > 4
    const at = Math.min(Math.max(drag.from + Math.round((e.clientX - drag.startX) / charWidth), 0), columns - 1)
    setDrag({ ...drag, at, moved })
  }
  function chordUp(chord: string) {
    if (!drag) return
    if (drag.moved) onChange(moveChord(line, drag.id, drag.at))
    else setEditing({ at: drag.from, id: drag.id, value: chord })
    setDrag(null)
  }

  return (
    <div className="relative font-mono text-base sm:text-lg" style={{ width: `${columns}ch` }}>
      <span ref={probe} aria-hidden className="invisible absolute whitespace-pre">0000000000</span>
      {/* The chord lane. */}
      <div
        ref={lane}
        role="presentation"
        className="relative h-[1.5em] cursor-copy select-none"
        onPointerMove={(e) => setHover(e.target === lane.current ? columnAt(e.clientX) : null)}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          if (e.target !== lane.current) return
          const at = columnAt(e.clientX)
          setEditing({ at, value: line.chords.find((c) => c.at === at)?.chord ?? '' })
        }}
      >
        {hover !== null && !editing && !drag && (
          <span aria-hidden className="pointer-events-none absolute top-0 font-semibold text-gold/35" style={{ left: `${hover}ch` }}>
            +
          </span>
        )}
        {line.chords.map((c) => {
          const at = drag?.id === c.id ? drag.at : c.at
          return (
            <button
              key={c.id}
              type="button"
              aria-label={`Chord ${c.chord}: change or drag to move`}
              className={[
                'absolute top-0 cursor-grab touch-none rounded px-0.5 -ml-0.5 font-semibold text-gold hover:bg-gold/15 active:cursor-grabbing',
                drag?.id === c.id && drag.moved ? 'bg-gold/20' : '',
              ].join(' ')}
              style={{ left: `${at}ch` }}
              onPointerDown={(e) => chordDown(e, c.id, c.at)}
              onPointerMove={chordMove}
              onPointerUp={() => chordUp(c.chord)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setEditing({ at: c.at, id: c.id, value: c.chord })
                } else if (e.key === 'Delete' || e.key === 'Backspace') {
                  onChange(setChord(line, c.at, '', c.id))
                }
              }}
            >
              {c.chord}
            </button>
          )
        })}
      </div>
      <input
        ref={inputRef}
        value={line.text}
        placeholder={placeholder}
        spellCheck={false}
        aria-label="Lyrics"
        onChange={(e) => onChange(retext(line, e.target.value), true)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCopy={(e) => copy(e, false)}
        onCut={(e) => copy(e, true)}
        className="block w-full bg-transparent leading-snug whitespace-pre text-white outline-none placeholder:text-white/25 focus:bg-white/[0.03]"
      />
      {editing && (
        <ChordPicker
          anchor={pickerAnchor}
          value={editing.value}
          existing={!!editing.id}
          suggestions={suggestions}
          onCancel={() => setEditing(null)}
          onPick={(chord) => {
            onChange(setChord(line, editing.at, chord, editing.id))
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

/** The small box for typing or picking a chord, under the spot it goes. */
function ChordPicker({
  anchor,
  value: initial,
  existing,
  suggestions,
  onPick,
  onCancel,
}: {
  anchor: () => { left: number; top: number; bottom: number }
  value: string
  existing: boolean
  suggestions: string[]
  onPick: (chord: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(initial)
  const box = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)

  // Drawn over the page (a section scrolls sideways, which would cut it off), under the
  // spot when there's room and above it when not, kept on screen, and following on scroll.
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current
      if (!el) return
      const a = anchor()
      const { offsetWidth: width, offsetHeight: height } = el
      const below = a.bottom + 4
      const above = a.top - height - 4
      const top = below + height > window.innerHeight - 8 && above > 8 ? above : below
      setPosition({ left: Math.min(Math.max(a.left, 8), window.innerWidth - width - 8), top })
    }
    place()
    field.current?.focus({ preventScroll: true })
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor])

  // A click anywhere else, or Escape, closes it without changing anything.
  useEffect(() => {
    const close = (e: globalThis.PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onCancel()
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [onCancel])

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label="Chord"
      className="fixed z-50 w-64 rounded-2xl border border-white/15 bg-[#1d1236] p-3 font-sans text-sm shadow-xl shadow-black/40"
      // Off screen (not hidden, so its field can take the caret) until it's placed.
      style={position ?? { left: -9999, top: 0 }}
    >
      <input
        ref={field}
        value={value}
        placeholder="Chord, e.g. G or F#m7"
        aria-label="Chord"
        spellCheck={false}
        onChange={(e) => setValue(e.target.value.replace(/[[\]]/g, ''))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onPick(value)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
        className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 font-mono text-base text-white outline-none focus:border-violet"
      />
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.slice(0, 14).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onPick(s)}
              className={['rounded-full border px-2.5 py-0.5 font-mono font-semibold transition', s === value ? 'border-gold bg-gold/20 text-gold' : 'border-white/15 text-gold hover:bg-white/10'].join(' ')}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        {existing ? (
          <button type="button" onClick={() => onPick('')} className="text-xs font-medium text-[#ffb39a] hover:underline">
            Remove chord
          </button>
        ) : (
          <span className="text-xs text-white/40">Enter to add</span>
        )}
        <button type="button" onClick={() => onPick(value)} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink">
          {existing ? 'Change' : 'Add'}
        </button>
      </div>
    </div>,
    document.body,
  )
}
