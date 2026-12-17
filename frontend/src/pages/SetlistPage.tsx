import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Alert, Badge, Button, buttonClasses } from '@setlist/design-system'
import {
  can,
  type SetlistItem,
  setlistQueryOptions,
  useDeleteSetlist,
  useResetLive,
  useRemoveItem,
  useUpdateSetlist,
  useReorderItems,
} from '../api/setlists'
import { PageHeader } from '../components/AppShell'
import { CheckIcon, CopyIcon, EditIcon, PlayIcon, PrintIcon, ShareIcon, TrashIcon, UndoIcon } from '../components/icons'
import { type MenuAction, MoreMenu } from '../components/MoreMenu'
import { BackLink, EmptyState, PageError, PageLoading } from '../components/QueryStates'
import { errorMessage } from '../lib/errors'
import { AddItemPanel } from '../components/setlist/AddItemPanel'
import { DuplicateSetlistDialog } from '../components/setlist/DuplicateSetlistDialog'
import { ItemEditDialog } from '../components/setlist/ItemEditDialog'
import { SortableItemRow } from '../components/setlist/ItemRow'
import { sectionLengths, songNumbers } from '../components/setlist/item-utils'
import { SetlistDetailsDialog } from '../components/setlist/SetlistDetailsDialog'
import { ShareDialog } from '../components/setlist/ShareDialog'
import { SetlistPrint } from '../components/setlist/SetlistPrint'
import { SummaryBar } from '../components/setlist/SummaryBar'
import { formatEventDate, statusTone } from '../lib/setlist-format'
import { useConfirm } from '../lib/use-confirm'
import { usePrintSheet } from '../lib/use-print-sheet'

type Open = { kind: 'details' } | { kind: 'duplicate' } | { kind: 'share' } | { kind: 'item'; item: SetlistItem } | null

export function SetlistPage() {
  const { setlistId = '' } = useParams()
  const query = useQuery(setlistQueryOptions(setlistId))
  const [open, setOpen] = useState<Open>(null)
  const reorder = useReorderItems(setlistId)
  const removeItem = useRemoveItem(setlistId)
  const reset = useResetLive(setlistId)
  const setStatus = useUpdateSetlist(setlistId)
  const remove = useDeleteSetlist(setlistId)
  const confirm = useConfirm()
  const navigate = useNavigate()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const items = query.data?.items
  const numbers = useMemo(() => songNumbers(items ?? []), [items])
  const sections = useMemo(() => sectionLengths(items ?? []), [items])

  const sheet = usePrintSheet(query.data?.name, () => (items ?? []).map((i) => i.song?.chart ?? '').join(''))

  if (query.isPending) return <PageLoading />
  if (query.isError) return <PageError error={query.error} retry={() => query.refetch()} notFoundLabel="setlist" />

  const setlist = query.data
  const editable = can(setlist.myRole, 'editor')
  const isOwner = setlist.myRole === 'owner'
  const date = setlist.eventDate ? formatEventDate(setlist.eventDate).long : null

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const ids = setlist.items.map((i) => i.id)
    reorder.mutate(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  async function onDelete() {
    const ok = await confirm({
      title: `Delete “${setlist.name}”?`,
      description: `${setlist.band ? `It’s deleted for everyone in ${setlist.band.name}. ` : ''}This can’t be undone.`,
      confirmLabel: 'Delete setlist',
    })
    if (ok) remove.mutate(undefined, { onSuccess: () => navigate('/', { replace: true }) })
  }

  // Buttons of their own from small screens up; behind ⋯ on phones.
  const moreActions: MenuAction[] = [
    { label: 'Print', icon: <PrintIcon size={16} />, onSelect: () => void sheet.print(), disabled: setlist.items.length === 0 },
    ...(editable ? [{ label: 'Details', icon: <EditIcon size={16} />, onSelect: () => setOpen({ kind: 'details' }) }] : []),
    ...(isOwner
      ? [
          { label: 'Duplicate', icon: <CopyIcon size={16} />, onSelect: () => setOpen({ kind: 'duplicate' }) },
          { label: 'Delete', icon: <TrashIcon size={16} />, onSelect: () => void onDelete(), disabled: remove.isPending, tone: 'danger' as const },
        ]
      : []),
  ]

  const actionError = reorder.error ?? removeItem.error ?? remove.error ?? reset.error ?? setStatus.error
  // Played or skipped in live mode: what "Reset played" would clear.
  const marked = setlist.items.filter((i) => i.liveStatus === 'played' || i.liveStatus === 'skipped').length

  return (
    <>
      <BackLink to="/">Setlists</BackLink>
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2 normal-case tracking-normal">
            {setlist.band ? <Badge tone="violet">{setlist.band.name}</Badge> : <Badge>Personal</Badge>}
            <Badge tone={statusTone[setlist.status]}>{setlist.status}</Badge>
            {!isOwner && <Badge tone="gold">You’re {setlist.myRole === 'editor' ? 'an editor' : 'a viewer'}</Badge>}
          </span>
        }
        title={setlist.name}
        description={[date, setlist.venue].filter(Boolean).join(' · ') || undefined}
        actionsAt="below"
        actions={
          <>
            {/* Draft → Ready → Performed in one tap; a setlist turns Performed by itself once its date has passed. */}
            {editable && setlist.status !== 'performed' && (
              <Button
                variant="outline"
                className="max-sm:px-3.5"
                icon={<CheckIcon size={16} />}
                disabled={setStatus.isPending}
                onClick={() => setStatus.mutate({ status: setlist.status === 'draft' ? 'ready' : 'performed' })}
              >
                {setlist.status === 'draft' ? 'Mark ready' : 'Mark performed'}
              </Button>
            )}
            <Button variant="outline" className="max-sm:px-3.5" icon={<ShareIcon size={16} />} onClick={() => setOpen({ kind: 'share' })}>
              {isOwner ? 'Share' : 'People'}
            </Button>
            {moreActions.map((a) => (
              <Button key={a.label} variant="outline" className="max-sm:hidden" icon={a.icon} disabled={a.disabled} onClick={a.onSelect}>
                {a.label}
              </Button>
            ))}
            <MoreMenu label="More actions" actions={moreActions} className="ml-auto rounded-full border border-white/50 sm:hidden" />
          </>
        }
      />

      {setlist.notes && <p className="-mt-4 mb-6 max-w-3xl whitespace-pre-wrap text-white/70">{setlist.notes}</p>}
      {actionError && <Alert className="mb-6">{errorMessage(actionError)}</Alert>}

      <SummaryBar
        setlist={setlist}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {editable && marked > 0 && (
              <Button
                variant="outline"
                className="max-sm:flex-1 max-sm:px-3.5"
                icon={<UndoIcon size={16} />}
                disabled={reset.isPending}
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Reset played songs?',
                    description: `${marked} ${marked === 1 ? 'item is' : 'items are'} marked played or skipped. They all go back to not played yet, so you can run the show again.`,
                    confirmLabel: 'Reset',
                    tone: 'default',
                  })
                  if (ok) reset.mutate()
                }}
              >
                Reset played
              </Button>
            )}
            <Link to={`/setlists/${setlist.id}/live`} className={buttonClasses({ className: 'max-sm:flex-1 max-sm:px-3.5' })}>
              <PlayIcon size={16} /> Live mode
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Running order">
          {setlist.items.length === 0 ? (
            <EmptyState
              title="An empty stage"
              description={editable ? 'Add songs from the library, breaks, set dividers and the encore.' : 'Nothing has been added yet.'}
            />
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={setlist.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                <ol className="space-y-1.5">
                  {setlist.items.map((item) => (
                    <SortableItemRow
                      key={item.id}
                      item={item}
                      number={numbers.get(item.id)}
                      section={sections.get(item.id)}
                      editable={editable}
                      onEdit={() => setOpen({ kind: 'item', item })}
                      onRemove={() => removeItem.mutate(item.id)}
                      removing={removeItem.isPending && removeItem.variables === item.id}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}
          {editable && setlist.items.length > 1 && (
            <p className="mt-4 text-sm text-white/45">Drag the handle to reorder. Gold values are changed for this show.</p>
          )}
        </section>

        {editable && (
          <div className="lg:sticky lg:top-24">
            <AddItemPanel setlist={setlist} />
          </div>
        )}
      </div>

      {sheet.ready && <SetlistPrint setlist={setlist} />}
      {open?.kind === 'details' && <SetlistDetailsDialog setlist={setlist} onClose={() => setOpen(null)} />}
      {open?.kind === 'duplicate' && <DuplicateSetlistDialog setlist={setlist} onClose={() => setOpen(null)} />}
      {open?.kind === 'share' && <ShareDialog setlist={setlist} onClose={() => setOpen(null)} />}
      {open?.kind === 'item' && <ItemEditDialog setlistId={setlist.id} item={open.item} onClose={() => setOpen(null)} />}
    </>
  )
}
