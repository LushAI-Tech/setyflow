import type { ReactNode } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Badge, IconButton } from '@setlist/design-system'
import type { SetlistItem } from '../../api/setlists'
import { formatDuration, formatLength } from '../../lib/music'
import {
  ArrowRightIcon,
  CheckIcon,
  CoffeeIcon,
  EditIcon,
  GripIcon,
  NoteIcon,
  SkipIcon,
  StarIcon,
  TrashIcon,
} from '../icons'
import { isOverridden, itemTitle } from './item-utils'

type RowProps = {
  item: SetlistItem
  number?: number
  section?: { durationSec: number; unknown: number; songs: number }
  editable: boolean
  onEdit: () => void
  onRemove: () => void
  removing?: boolean
}

/** One sortable row. Dragging starts only from the grip, so the row's buttons stay clickable. */
export function SortableItemRow(props: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: props.item.id,
    disabled: !props.editable,
  })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={['relative', isDragging ? 'z-10 opacity-90 shadow-2xl' : ''].join(' ')}
    >
      <ItemRow
        {...props}
        grip={
          props.editable ? (
            <button
              ref={setActivatorNodeRef}
              type="button"
              aria-label={`Move ${itemTitle(props.item)}`}
              className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-white/35 transition hover:bg-white/10 hover:text-white active:cursor-grabbing"
              {...attributes}
              {...listeners}
            >
              <GripIcon />
            </button>
          ) : null
        }
        dragging={isDragging}
      />
    </li>
  )
}

function ItemRow({ item, number, section, editable, onEdit, onRemove, removing, grip, dragging }: RowProps & { grip: ReactNode; dragging: boolean }) {
  const actions = editable && (
    <div className="flex shrink-0 items-center opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
      <IconButton size="sm" label={`Edit ${itemTitle(item)}`} onClick={onEdit}>
        <EditIcon size={16} />
      </IconButton>
      <IconButton size="sm" tone="danger" label={`Remove ${itemTitle(item)}`} onClick={onRemove} disabled={removing}>
        <TrashIcon size={16} />
      </IconButton>
    </div>
  )
  const surface = ['group flex items-center gap-2 rounded-2xl px-2 py-2 sm:gap-3', dragging ? 'bg-plum ring-1 ring-white/30' : ''].join(' ')

  if (item.type === 'set_divider' || item.type === 'encore') {
    return (
      <div className={[surface, 'mt-4 first:mt-0'].join(' ')}>
        {grip}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {item.type === 'encore' && <StarIcon className="shrink-0 text-gold" />}
          <span className={['truncate text-sm font-semibold tracking-[0.2em] uppercase', item.type === 'encore' ? 'text-gold' : 'text-violet'].join(' ')}>
            {itemTitle(item)}
          </span>
          <span className="h-px flex-1 bg-white/15" />
          {section && (section.songs > 0 || section.durationSec > 0) && (
            <span className="shrink-0 text-xs text-white/55 tabular-nums">
              {section.songs} {section.songs === 1 ? 'song' : 'songs'} · {formatLength(section.durationSec)}
              {section.unknown > 0 && ` + ${section.unknown} ?`}
            </span>
          )}
        </div>
        {actions}
      </div>
    )
  }

  if (item.type === 'note' || item.type === 'break') {
    const isBreak = item.type === 'break'
    return (
      <div className={surface}>
        {grip}
        <div className={['flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-dashed px-3 py-2.5', isBreak ? 'border-white/20' : 'border-white/10'].join(' ')}>
          {isBreak ? <CoffeeIcon className="shrink-0 text-white/60" /> : <NoteIcon className="shrink-0 text-white/50" />}
          <span className={['min-w-0 flex-1 truncate', isBreak ? 'text-white/85' : 'text-white/70 italic'].join(' ')}>{itemTitle(item)}</span>
          {isBreak && item.durationSec != null && <span className="text-sm text-white/60 tabular-nums">{formatLength(item.durationSec)}</span>}
        </div>
        {actions}
      </div>
    )
  }

  // song
  const e = item.effective
  const meta: { label: string; value: string | number | null; field?: 'key' | 'bpm' | 'durationSec' }[] = [
    { label: 'Key', value: e.key, field: 'key' },
    { label: 'BPM', value: e.bpm, field: 'bpm' },
    { label: 'Length', value: e.durationSec != null ? formatDuration(e.durationSec) : null, field: 'durationSec' },
  ]
  const details = [
    e.capo ? `Capo ${e.capo}` : null,
    e.tuning && e.tuning.toLowerCase() !== 'standard' ? e.tuning : null,
    item.leadVocal ? `🎤 ${item.leadVocal}` : null,
    item.notes,
  ].filter(Boolean)

  return (
    <div className={[surface, 'bg-white/[0.04] hover:bg-white/[0.07]'].join(' ')}>
      {grip}
      <span className="w-6 shrink-0 text-right text-sm text-white/45 tabular-nums">{number}</span>
      <LiveMark status={item.liveStatus} />
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-center gap-2">
          <span className={['truncate font-medium', item.liveStatus === 'skipped' ? 'text-white/45 line-through' : ''].join(' ')}>{e.title}</span>
          {!item.song && <Badge>one-off</Badge>}
          {item.song?.archivedAt && <Badge>archived</Badge>}
        </div>
        {details.length > 0 && <div className="truncate text-sm text-white/55">{details.join(' · ')}</div>}
      </div>
      <dl className="flex shrink-0 gap-3 text-right text-sm tabular-nums sm:gap-5">
        {meta.map((m) => (
          <div key={m.label} className={['w-10 sm:w-12', m.label === 'BPM' ? 'hidden sm:block' : ''].join(' ')}>
            <dt className="sr-only">{m.label}</dt>
            <dd className={m.value == null ? 'text-white/25' : m.field && isOverridden(item, m.field) ? 'font-semibold text-gold' : ''}>
              {m.value ?? '–'}
            </dd>
          </div>
        ))}
      </dl>
      <span className="w-5 shrink-0" title={item.transition === 'segue' ? 'Segues into the next song' : item.transition === 'pause' ? 'Pause after' : undefined}>
        {item.transition === 'segue' && <ArrowRightIcon size={16} className="text-ember" aria-label="Segue" />}
        {item.transition === 'pause' && <span className="text-xs text-white/50">‖</span>}
      </span>
      {actions}
    </div>
  )
}

function LiveMark({ status }: { status: SetlistItem['liveStatus'] }) {
  if (status === 'played') return <CheckIcon size={16} className="shrink-0 text-emerald-300" aria-label="Played" />
  if (status === 'skipped') return <SkipIcon size={16} className="shrink-0 text-white/40" aria-label="Skipped" />
  return null
}
