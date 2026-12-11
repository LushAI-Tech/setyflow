import type { PointerEvent } from 'react'
import { IconButton } from '@setlist/design-system'
import type { ChartLine, LyricLine, Section } from '../../lib/chart-doc'
import { SECTION_TYPES, type SectionType, sectionType } from '../../lib/chart-edit'
import { ChevronDownIcon, ChevronUpIcon, ClipboardIcon, CopyIcon, DuplicateIcon, NoteIcon, PlusIcon, ScissorsIcon, TrashIcon, XIcon } from '../icons'
import { type LineKeys, LyricLineEditor } from './LyricLineEditor'

export type SectionActions = {
  onLabel: (label: string) => void
  onType: (type: SectionType) => void
  onMove: (by: -1 | 1) => void
  onDuplicate: () => void
  onCopy: () => void
  onCut: () => void
  onDelete: () => void
  /** Replaces one line (typing merges into one undo step). */
  onLine: (line: ChartLine, typing?: boolean) => void
  onRemoveLine: (lineId: string) => void
  onAddLine: (kind: 'lyrics' | 'cue') => void
  /** A tab section's whole text. */
  onTabText: (text: string) => void
  keysFor: (line: LyricLine) => LineKeys
  /** Pressing on a line: the start of dragging across lines, or Shift to select up to it. */
  onLinePointerDown: (lineId: string, e: PointerEvent) => void
  onLineFocus: (lineId: string) => void
  inputRef: (lineId: string) => (el: HTMLInputElement | null) => void
}

/**
 * A section as it shows in the chart (a chorus gets the violet bar), with its
 * heading, type and actions on top and its lines below.
 */
export function SectionCard({
  section,
  first,
  last,
  suggestions,
  selected,
  actions,
}: {
  section: Section
  first: boolean
  last: boolean
  suggestions: string[]
  /** Lines selected across the chart. */
  selected: Set<string>
  actions: SectionActions
}) {
  const type = sectionType(section)
  const lyricCount = section.lines.filter((l) => l.kind === 'lyrics').length

  return (
    <section
      aria-label={section.label || type}
      className={['group rounded-2xl py-3 pr-2 transition focus-within:bg-white/[0.02] hover:bg-white/[0.02]', section.kind === 'chorus' ? 'border-l-2 border-violet pl-4' : 'pl-3'].join(' ')}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {section.kind === 'plain' ? (
          <input
            value=""
            placeholder="Add a heading"
            aria-label="Section heading"
            onChange={(e) => actions.onLabel(e.target.value)}
            className="min-w-0 flex-1 bg-transparent font-sans text-xs font-medium tracking-[0.2em] text-white/40 uppercase outline-none placeholder:text-white/30 focus:text-violet"
          />
        ) : section.kind === 'tab' ? (
          <span className="flex-1 font-sans text-xs font-medium tracking-[0.2em] text-violet uppercase">Tab</span>
        ) : (
          <input
            value={section.label}
            placeholder={section.kind === 'chorus' ? 'Chorus' : 'Section heading'}
            aria-label="Section heading"
            onChange={(e) => actions.onLabel(e.target.value)}
            className="min-w-0 flex-1 bg-transparent font-sans text-xs font-medium tracking-[0.2em] text-violet uppercase outline-none placeholder:text-violet/70"
          />
        )}
        <div className="flex items-center gap-0.5 opacity-70 transition group-focus-within:opacity-100 group-hover:opacity-100">
          <select
            value={type}
            aria-label="Section type"
            onChange={(e) => actions.onType(e.target.value as SectionType)}
            className="h-8 rounded-full border border-white/15 bg-[#160d2b] px-2 font-sans text-xs text-white/80 outline-none focus:border-violet"
          >
            {SECTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <IconButton size="sm" label="Move up" disabled={first} onClick={() => actions.onMove(-1)}>
            <ChevronUpIcon size={16} />
          </IconButton>
          <IconButton size="sm" label="Move down" disabled={last} onClick={() => actions.onMove(1)}>
            <ChevronDownIcon size={16} />
          </IconButton>
          <IconButton size="sm" label="Duplicate section" onClick={actions.onDuplicate}>
            <DuplicateIcon size={16} />
          </IconButton>
          <IconButton size="sm" label="Copy section" onClick={actions.onCopy}>
            <CopyIcon size={16} />
          </IconButton>
          <IconButton size="sm" label="Cut section" onClick={actions.onCut}>
            <ScissorsIcon size={16} />
          </IconButton>
          <IconButton size="sm" tone="danger" label="Delete section" onClick={actions.onDelete}>
            <TrashIcon size={16} />
          </IconButton>
        </div>
      </div>

      {section.kind === 'tab' ? (
        <textarea
          value={section.lines.map((l) => (l.kind === 'lyrics' || l.kind === 'raw' ? l.text : `{c: ${l.text}}`)).join('\n')}
          onChange={(e) => actions.onTabText(e.target.value)}
          spellCheck={false}
          aria-label="Tab"
          rows={Math.max(section.lines.length, 4)}
          placeholder="e|--0--3--5--|"
          className="w-full resize-y rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-sm whitespace-pre text-white/85 outline-none focus:border-violet"
        />
      ) : (
        <div className="overflow-x-auto pb-1">
          {section.lines.map((line) => (
            <div
              key={line.id}
              data-line={line.id}
              onPointerDown={(e) => actions.onLinePointerDown(line.id, e)}
              onFocus={() => actions.onLineFocus(line.id)}
              className={['rounded-md transition-colors', selected.has(line.id) ? 'bg-violet/25 ring-1 ring-violet/50 ring-inset' : ''].join(' ')}
            >
            {line.kind === 'lyrics' ? (
              <LyricLineEditor
                line={line}
                suggestions={suggestions}
                placeholder={lyricCount === 1 ? 'Type the words…' : undefined}
                inputRef={actions.inputRef(line.id)}
                onChange={(l, typing) => actions.onLine(l, typing)}
                keys={actions.keysFor(line)}
              />
            ) : line.kind === 'cue' ? (
              <div className="my-1 flex items-center gap-1">
                <input
                  value={line.text}
                  placeholder="Cue, e.g. Build, or Repeat chorus x2"
                  aria-label="Cue"
                  onChange={(e) => actions.onLine({ ...line, text: e.target.value }, true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace' && !line.text) {
                      e.preventDefault()
                      actions.onRemoveLine(line.id)
                    }
                  }}
                  className="w-72 max-w-full rounded-md bg-white/10 px-2 py-0.5 font-sans text-sm text-white/80 italic outline-none placeholder:text-white/35 focus:bg-white/15"
                />
                <IconButton size="sm" label="Remove cue" onClick={() => actions.onRemoveLine(line.id)}>
                  <XIcon size={14} />
                </IconButton>
              </div>
            ) : (
              // Something only ChordPro text shows (a {title}, a # note): kept as it is.
              <div className="my-1 flex items-center gap-1">
                <code title="Kept as written. Edit it in the song’s chart text." className="rounded-md bg-black/30 px-2 py-0.5 text-xs text-white/50">
                  {line.text}
                </code>
                <IconButton size="sm" label="Remove" onClick={() => actions.onRemoveLine(line.id)}>
                  <XIcon size={14} />
                </IconButton>
              </div>
            )}
            </div>
          ))}
        </div>
      )}

      {section.kind !== 'tab' && (
        <div className="mt-1 flex gap-3 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
          <button type="button" onClick={() => actions.onAddLine('lyrics')} className="flex items-center gap-1 text-xs text-white/55 hover:text-white">
            <PlusIcon size={14} /> Line
          </button>
          <button type="button" onClick={() => actions.onAddLine('cue')} className="flex items-center gap-1 text-xs text-white/55 hover:text-white">
            <NoteIcon size={14} /> Cue
          </button>
        </div>
      )}
    </section>
  )
}

/** Buttons for adding a section here: compact between sections, open at the end. */
export function AddSection({ open, onAdd, onPaste }: { open?: boolean; onAdd: (type: SectionType) => void; onPaste: () => void }) {
  const types: SectionType[] = ['Verse', 'Chorus', 'Pre-chorus', 'Bridge', 'Intro', 'Outro', 'Tab']
  return (
    <div className={['flex flex-wrap items-center gap-1.5', open ? 'mt-4 rounded-2xl border border-dashed border-white/15 p-3' : 'group/add py-1 pl-3'].join(' ')}>
      <span className={['flex items-center gap-1 text-xs font-medium text-white/50', open ? '' : 'group-hover/add:text-white/70'].join(' ')}>
        <PlusIcon size={14} /> {open ? 'Add section' : ''}
      </span>
      {types.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onAdd(t)}
          className={[
            'rounded-full border border-white/15 px-2.5 py-0.5 text-xs text-white/75 transition hover:border-violet hover:bg-violet/15 hover:text-white',
            open ? '' : 'opacity-0 group-hover/add:opacity-100 focus:opacity-100 pointer-coarse:opacity-100',
          ].join(' ')}
        >
          {t}
        </button>
      ))}
      {/* A copied or cut section (or ChordPro from anywhere) goes in here. */}
      <button
        type="button"
        onClick={onPaste}
        className={[
          'flex items-center gap-1 rounded-full border border-dashed border-white/25 px-2.5 py-0.5 text-xs text-white/75 transition hover:border-violet hover:bg-violet/15 hover:text-white',
          open ? '' : 'opacity-0 group-hover/add:opacity-100 focus:opacity-100 pointer-coarse:opacity-100',
        ].join(' ')}
      >
        <ClipboardIcon size={12} /> Paste
      </button>
    </div>
  )
}
