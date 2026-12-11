import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Alert, Badge, Button, IconButton } from '@setlist/design-system'
import { AddSection, SectionCard, type SectionActions } from './SectionCard'
import type { LineKeys } from './LyricLineEditor'
import { RedoIcon, UndoIcon } from '../icons'
import { BackLink } from '../QueryStates'
import { type ChartDoc, cueLine, type Section, isEmptyDoc, type LyricLine, lyricLine, section, toChartDoc, toChordPro } from '../../lib/chart-doc'
import {
  chordSuggestions,
  copyLines,
  copySection,
  deleteLines,
  insertSections,
  joinLines,
  lineOrder,
  linesBetween,
  moveSection,
  newSection,
  pasteOverLines,
  pasteText,
  removeSection,
  replaceLine,
  sectionIsEmpty,
  setSectionType,
  splitLine,
  updateSection,
} from '../../lib/chart-edit'
import { errorMessage } from '../../lib/errors'
import { useConfirm } from '../../lib/use-confirm'

type History = { past: ChartDoc[]; doc: ChartDoc; future: ChartDoc[]; mergeKey?: string }

/** Undo history; changes with the same `mergeKey` in a row (typing on one line) are one step. */
function useHistory(initial: () => ChartDoc) {
  const [history, setHistory] = useState<History>(() => ({ past: [], doc: initial(), future: [] }))
  const change = useCallback((fn: (doc: ChartDoc) => ChartDoc, mergeKey?: string) => {
    setHistory((h) => {
      const doc = fn(h.doc)
      if (doc === h.doc) return h
      const merge = mergeKey !== undefined && mergeKey === h.mergeKey
      return { past: merge ? h.past : [...h.past.slice(-199), h.doc], doc, future: [], mergeKey }
    })
  }, [])
  const undo = useCallback(() => {
    setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), doc: h.past[h.past.length - 1], future: [h.doc, ...h.future] } : h))
  }, [])
  const redo = useCallback(() => {
    setHistory((h) => (h.future.length ? { past: [...h.past, h.doc], doc: h.future[0], future: h.future.slice(1) } : h))
  }, [])
  return { ...history, change, undo, redo }
}

/** A new chart: one section without a heading, until you give it one (or paste a song in). */
const EMPTY_CHART = (): ChartDoc => ({ sections: [section('plain')] })

const blurInputs = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

/**
 * The Chart Editor: a song's chart laid out as it shows, edited in place, saved
 * as ChordPro. The page around it loads the song and says how to save it.
 */
export function ChartEditor({
  title,
  songKey,
  chart,
  backTo,
  saving,
  saveError,
  onSave,
}: {
  title: string
  /** The key the chart is written in, for chord suggestions. */
  songKey: string | null
  chart: string | null
  /** Where Back, Cancel and a finished save go. */
  backTo: string
  saving: boolean
  saveError: unknown
  /** Saves the chart's ChordPro; call `done` once it's saved. */
  onSave: (chart: string, done: () => void) => void
}) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { doc, past, future, change, undo, redo } = useHistory(() => (chart ? toChartDoc(chart) : EMPTY_CHART()))
  const [baseline] = useState(() => toChordPro(doc))
  const chordPro = useMemo(() => toChordPro(doc), [doc])
  const dirty = chordPro !== baseline
  const empty = isEmptyDoc(doc)
  const suggestions = useMemo(() => chordSuggestions(songKey, doc), [songKey, doc])

  // A short note in the toolbar ("Copied Chorus"), gone after a moment.
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const say = useCallback((text: string) => {
    setNotice(text)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 2500)
  }, [])
  useEffect(() => () => clearTimeout(noticeTimer.current), [])

  // Sections copied or cut here, for when the page can't read the clipboard.
  const [clip, setClip] = useState<Section[] | null>(null)
  const sectionName = (s: Section) => s.label.trim() || (s.kind === 'chorus' ? 'Chorus' : s.kind === 'tab' ? 'Tab' : 'the section')
  const copyOut = (s: Section) => {
    setClip([s])
    // As ChordPro, so it also pastes into the chart text box, another song or another app.
    void navigator.clipboard?.writeText(toChordPro({ sections: [s] })).catch(() => {})
  }

  /** Pastes the clipboard's chart (or what was copied here) after the section `afterId`. */
  const pasteAfter = (afterId: string | null) => async () => {
    let added: Section[] = []
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (text) added = toChartDoc(text).sections
    } catch {
      // Not allowed to read it: use what was copied here.
    }
    if (!added.length && clip) added = clip.map(copySection)
    if (!added.length) {
      say('Nothing to paste yet: copy or cut a section first')
      return
    }
    change((d) => insertSections(d, afterId, added))
    const firstLine = added[0].lines.find((l) => l.kind === 'lyrics')
    if (firstLine && added[0].kind !== 'tab') focusNext.current = { id: firstLine.id, at: 0 }
    say(added.length === 1 ? `Pasted ${sectionName(added[0])}` : `Pasted ${added.length} sections`)
  }

  // Where the caret goes after the next render (a new line, a joined one).
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const focusNext = useRef<{ id: string; at: number } | null>(null)
  useLayoutEffect(() => {
    const target = focusNext.current
    const el = target && inputs.current.get(target.id)
    if (!target || !el) return
    focusNext.current = null
    el.focus()
    el.setSelectionRange(target.at, target.at)
  })
  const inputRef = useCallback(
    (lineId: string) => (el: HTMLInputElement | null) => {
      if (el) inputs.current.set(lineId, el)
      else inputs.current.delete(lineId)
    },
    [],
  )

  const save = useCallback(() => {
    if (!dirty || empty || saving) return
    onSave(chordPro, () => navigate(backTo))
  }, [dirty, empty, saving, onSave, chordPro, navigate, backTo])

  // Unsaved work: ask before leaving through any link in the app, and before closing the tab.
  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href]')
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) return
      const url = new URL(link.href)
      if (url.origin !== window.location.origin) return
      e.preventDefault()
      e.stopPropagation()
      void confirm({
        title: 'Leave without saving?',
        description: 'Your changes to this chart will be lost.',
        confirmLabel: 'Leave',
      }).then((ok) => ok && navigate(url.pathname + url.search))
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty, confirm, navigate])

  // Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) go through the editor's history; Ctrl+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'z' || key === 'y') {
        e.preventDefault()
        if (key === 'y' || e.shiftKey) redo()
        else undo()
      } else if (key === 's') {
        e.preventDefault()
        save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, save])

  // Several lines selected (drag across them, Shift+click, or Shift+↑/↓): copy, cut,
  // paste over or delete them together, across sections.
  const [sel, setSel] = useState<{ anchor: string; focus: string } | null>(null)
  const selectedIds = useMemo(() => (sel ? linesBetween(doc, sel.anchor, sel.focus) : []), [sel, doc])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const lastFocused = useRef<string | null>(null)
  const dragFrom = useRef<string | null>(null)

  // Dragging from one line onto another selects whole lines.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const from = dragFrom.current
      if (!from || !e.buttons) return
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-line]')?.getAttribute('data-line')
      if (!over || (over === from && !sel)) return
      window.getSelection()?.removeAllRanges()
      blurInputs()
      setSel({ anchor: from, focus: over })
    }
    const onUp = () => (dragFrom.current = null)
    // Pressing anywhere else lets go of the selection.
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('[data-line]')) setSel(null)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [sel])

  // With lines selected: Ctrl+C / Ctrl+X / Ctrl+V and Delete act on all of them.
  useEffect(() => {
    if (!selectedIds.length) return
    const count = selectedIds.length === 1 ? '1 line' : `${selectedIds.length} lines`
    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault()
      e.clipboardData?.setData('text/plain', copyLines(doc, selectedIds))
      if (e.type === 'cut') {
        change((d) => deleteLines(d, selectedIds))
        setSel(null)
        say(`Cut ${count}`)
      } else say(`Copied ${count}`)
    }
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain')
      if (!text) return
      e.preventDefault()
      const result = pasteOverLines(doc, selectedIds, text)
      change(() => result.doc)
      focusNext.current = result.caret
      setSel(null)
    }
    const onKey = (e: KeyboardEvent) => {
      // The key that started the selection (Shift+↓ in a line) arrives here too: it's already done.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape') setSel(null)
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        change((d) => deleteLines(d, selectedIds))
        setSel(null)
        say(`Deleted ${count}`)
      } else if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        const ids = lineOrder(doc).map((l) => l.line.id)
        const next = ids[ids.indexOf(sel!.focus) + (e.key === 'ArrowUp' ? -1 : 1)]
        if (next) setSel({ anchor: sel!.anchor, focus: next })
      } else if (!e.ctrlKey && !e.metaKey && e.key.length === 1) setSel(null)
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCopy)
    document.addEventListener('paste', onPaste)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCopy)
      document.removeEventListener('paste', onPaste)
      document.removeEventListener('keydown', onKey)
    }
  }, [selectedIds, doc, sel, change, say])

  /** Lyric lines in reading order, for ↑ and ↓. */
  const lyricOrder = useMemo(
    () => doc.sections.filter((s) => s.kind !== 'tab').flatMap((s) => s.lines.filter((l): l is LyricLine => l.kind === 'lyrics')),
    [doc],
  )

  const keysFor = (sectionId: string) => (line: LyricLine): LineKeys => ({
    onEnter: (at) => {
      const [a, b] = splitLine(line, at)
      change((d) => replaceLine(d, line.id, [a, b]))
      focusNext.current = { id: b.id, at: 0 }
    },
    onBackspaceAtStart: () => {
      const s = doc.sections.find((x) => x.id === sectionId)
      if (!s) return
      const i = s.lines.findIndex((l) => l.id === line.id)
      const prev = s.lines[i - 1]
      if (prev?.kind === 'lyrics') {
        const joined = joinLines(prev, line)
        change((d) => replaceLine(replaceLine(d, line.id, []), prev.id, [joined]))
        focusNext.current = { id: prev.id, at: joined.text.length - line.text.length }
      } else if (!line.text && !line.chords.length && s.lines.length > 1) {
        // An empty line with nothing to join to: just remove it.
        const before = lyricOrder[lyricOrder.findIndex((l) => l.id === line.id) - 1]
        change((d) => replaceLine(d, line.id, []))
        if (before) focusNext.current = { id: before.id, at: before.text.length }
      }
    },
    onArrow: (direction, column) => {
      const target = lyricOrder[lyricOrder.findIndex((l) => l.id === line.id) + direction]
      const el = target && inputs.current.get(target.id)
      if (!el) return
      const at = Math.min(column, target.text.length)
      el.focus()
      el.setSelectionRange(at, at)
    },
    onCaret: (at) => {
      focusNext.current = { id: line.id, at }
    },
    onPaste: (text, start, end) => {
      // One stanza goes in as lines; a whole song goes in as sections, one per stanza.
      const result = pasteText(doc, sectionId, line, text, start, end)
      change(() => result.doc)
      focusNext.current = result.caret
      if (result.sections > 1) say(`Pasted ${result.sections} sections`)
    },
    onSelectLines: (direction) => {
      const ids = lineOrder(doc).map((l) => l.line.id)
      const next = ids[ids.indexOf(line.id) + direction]
      if (!next) return
      blurInputs()
      setSel({ anchor: line.id, focus: next })
    },
  })

  const actionsFor = (sectionId: string): SectionActions => ({
    onLabel: (label) => change((d) => updateSection(d, sectionId, (s) => ({ ...s, label, kind: s.kind === 'plain' ? 'verse' : s.kind })), `label:${sectionId}`),
    onType: (type) => change((d) => updateSection(d, sectionId, (s) => setSectionType(d, s, type))),
    onMove: (by) => change((d) => moveSection(d, sectionId, by)),
    onDuplicate: () => change((d) => insertSections(d, sectionId, d.sections.filter((s) => s.id === sectionId).map(copySection))),
    onDelete: async () => {
      const s = doc.sections.find((x) => x.id === sectionId)
      if (!s) return
      if (!sectionIsEmpty(s)) {
        const ok = await confirm({
          title: `Delete ${s.label.trim() || (s.kind === 'chorus' ? 'the chorus' : 'this section')}?`,
          description: 'Its words and chords go with it. You can undo this.',
          confirmLabel: 'Delete section',
        })
        if (!ok) return
      }
      change((d) => removeSection(d, sectionId))
    },
    onLine: (line, typing) => change((d) => replaceLine(d, line.id, [line]), typing ? `line:${line.id}` : undefined),
    onRemoveLine: (lineId) =>
      change((d) => updateSection(replaceLine(d, lineId, []), sectionId, (s) => (s.lines.length ? s : { ...s, lines: [lyricLine()] }))),
    onAddLine: (kind) => {
      const line = kind === 'cue' ? cueLine() : lyricLine()
      change((d) => updateSection(d, sectionId, (s) => ({ ...s, lines: [...s.lines, line] })))
      if (line.kind === 'lyrics') focusNext.current = { id: line.id, at: 0 }
    },
    onCopy: () => {
      const s = doc.sections.find((x) => x.id === sectionId)
      if (!s) return
      copyOut(s)
      say(`Copied ${sectionName(s)}: use Paste where it goes`)
    },
    onCut: () => {
      const s = doc.sections.find((x) => x.id === sectionId)
      if (!s) return
      copyOut(s)
      change((d) => removeSection(d, sectionId))
      say(`Cut ${sectionName(s)}: use Paste where it goes`)
    },
    onTabText: (text) =>
      change((d) => updateSection(d, sectionId, (s) => ({ ...s, lines: text.split('\n').map((t) => lyricLine(t)) })), `tab:${sectionId}`),
    keysFor: keysFor(sectionId),
    onLinePointerDown: (lineId, e) => {
      if (e.shiftKey) {
        // Shift+click: from the line you were on (or the selection's start) to this one.
        e.preventDefault()
        blurInputs()
        setSel({ anchor: sel?.anchor ?? lastFocused.current ?? lineId, focus: lineId })
        return
      }
      setSel(null)
      dragFrom.current = lineId
    },
    onLineFocus: (lineId) => {
      lastFocused.current = lineId
    },
    inputRef,
  })

  const addSection = (afterId: string | null) => (type: Parameters<typeof newSection>[1]) => {
    const added = newSection(doc, type)
    change((d) => insertSections(d, afterId, [added]))
    const first = added.lines[0]
    if (first?.kind === 'lyrics' && added.kind !== 'tab') focusNext.current = { id: first.id, at: 0 }
  }

  return (
    <>
      <BackLink to={backTo}>{title}</BackLink>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Chart editor</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-white/60">
            {title}
            {songKey && <Badge tone="gold">Key of {songKey}</Badge>}
          </p>
        </div>
      </div>

      {/* Stays in reach while scrolling a long chart, under the app's header. */}
      <div className="sticky top-16 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-y border-white/10 bg-ink/85 px-4 py-2 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border">
        <IconButton label="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}>
          <UndoIcon />
        </IconButton>
        <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}>
          <RedoIcon />
        </IconButton>
        <p className="min-w-0 flex-1 truncate text-sm text-white/55" role="status">
          {notice ??
            (selectedIds.length
              ? `${selectedIds.length} lines selected · Ctrl+C copy · Ctrl+X cut · Ctrl+V paste over · Delete`
              : dirty
                ? 'Unsaved changes'
                : 'Click above the words to add a chord · Drag across lines to select them')}
        </p>
        <Button variant="outline" size="sm" onClick={() => navigate(backTo)}>
          {dirty ? 'Cancel' : 'Done'}
        </Button>
        <Button size="sm" disabled={!dirty || empty || saving} onClick={save}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>

      {saveError != null && <Alert className="mb-4">Couldn’t save the chart: {errorMessage(saveError)}</Alert>}
      {dirty && empty && <p className="mb-4 text-sm text-white/55">Add some words or chords to save the chart.</p>}

      <div className={['rounded-3xl border border-white/10 bg-black/15 p-3 sm:p-6', sel ? 'select-none' : ''].join(' ')}>
        {doc.sections.map((s, i) => (
          <div key={s.id}>
            {i > 0 && <AddSection onAdd={addSection(doc.sections[i - 1].id)} onPaste={pasteAfter(doc.sections[i - 1].id)} />}
            <SectionCard section={s} first={i === 0} last={i === doc.sections.length - 1} suggestions={suggestions} selected={selected} actions={actionsFor(s.id)} />
          </div>
        ))}
        <AddSection open onAdd={addSection(doc.sections.at(-1)?.id ?? null)} onPaste={pasteAfter(doc.sections.at(-1)?.id ?? null)} />
      </div>
    </>
  )
}
