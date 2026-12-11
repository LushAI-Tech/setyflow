import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Dialog, IconButton, Select, TextField } from '@setlist/design-system'
import { bandsQueryOptions } from '../../api/bands'
import {
  type Setlist,
  type SetlistShare,
  sharesQueryOptions,
  useAddShare,
  useLeaveSetlist,
  useRemoveShare,
  useUpdateShare,
} from '../../api/setlists'
import { useAuthStore } from '../../stores/auth-store'
import { TrashIcon, UsersIcon } from '../icons'
import { errorMessage, fieldError } from '../../lib/errors'
import { useConfirm } from '../../lib/use-confirm'

type ShareRole = 'editor' | 'viewer'

/**
 * Who has the setlist. The owner shares with a person (by email) or with a
 * whole band, as editor or viewer; guests see the list and can leave.
 */
export function ShareDialog({ setlist, onClose }: { setlist: Setlist; onClose: () => void }) {
  const shares = useQuery(sharesQueryOptions(setlist.id))
  const me = useAuthStore((s) => s.user)
  const isOwner = setlist.myRole === 'owner'
  const remove = useRemoveShare(setlist.id)
  const leave = useLeaveSetlist(setlist.id)
  const confirm = useConfirm()
  const navigate = useNavigate()

  return (
    <Dialog
      open
      onClose={onClose}
      title={isOwner ? 'Share setlist' : 'People with access'}
      description={
        setlist.band
          ? `Everyone in ${setlist.band.name} can open this setlist. Share it with stand-ins or another band.`
          : 'Guests see this setlist only, not your other setlists or your song library.'
      }
    >
      {isOwner && <AddShareForm setlist={setlist} />}

      {(remove.error || leave.error) && <Alert className="mt-4">{errorMessage(remove.error ?? leave.error)}</Alert>}

      <h3 className="mt-6 mb-2 text-sm font-medium text-white/60">Shared with</h3>
      {shares.isPending ? (
        <p className="text-sm text-white/55">Loading…</p>
      ) : shares.isError ? (
        <Alert>{errorMessage(shares.error)}</Alert>
      ) : shares.data.length === 0 ? (
        <p className="text-sm text-white/55">Nobody yet.</p>
      ) : (
        <ul className="divide-y divide-white/10">
          {shares.data.map((share) => {
            const mine = share.user?.id === me?.id
            return (
              <ShareRow
                key={share.id}
                setlistId={setlist.id}
                share={share}
                editable={isOwner}
                mine={mine}
                onRemove={async () => {
                  if (mine && !isOwner) {
                    if (
                      await confirm({
                        title: 'Leave this setlist?',
                        description: 'You’ll need to be invited again to see it.',
                        confirmLabel: 'Leave setlist',
                      })
                    ) {
                      leave.mutate(share.id, { onSuccess: () => navigate('/', { replace: true }) })
                    }
                  } else {
                    remove.mutate(share.id)
                  }
                }}
              />
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}

function ShareRow({ setlistId, share, editable, mine, onRemove }: { setlistId: string; share: SetlistShare; editable: boolean; mine: boolean; onRemove: () => void }) {
  const update = useUpdateShare(setlistId)
  const name = share.user ? share.user.displayName : share.band!.name
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-medium">
        {share.band ? <UsersIcon size={16} /> : name.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {name} {mine && <span className="text-white/50">(you)</span>}
        </div>
        <div className="truncate text-sm text-white/55">{share.user ? share.user.email : 'Whole band'}</div>
      </div>
      {editable ? (
        <Select
          aria-label={`Role of ${name}`}
          className="w-32"
          value={share.role}
          disabled={update.isPending}
          onChange={(e) => update.mutate({ shareId: share.id, role: e.target.value as ShareRole })}
        >
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </Select>
      ) : (
        <Badge tone={share.role === 'editor' ? 'gold' : 'neutral'}>{share.role}</Badge>
      )}
      {(editable || mine) && (
        <IconButton label={mine && !editable ? 'Leave setlist' : `Stop sharing with ${name}`} tone="danger" onClick={onRemove}>
          <TrashIcon />
        </IconButton>
      )}
    </li>
  )
}

function AddShareForm({ setlist }: { setlist: Setlist }) {
  const [target, setTarget] = useState<'person' | 'band'>('person')
  const [email, setEmail] = useState('')
  const [bandId, setBandId] = useState('')
  const [role, setRole] = useState<ShareRole>('viewer')
  const bands = useQuery(bandsQueryOptions)
  const add = useAddShare(setlist.id)
  const otherBands = bands.data?.filter((b) => b.id !== setlist.bandId) ?? []

  function submit(e: FormEvent) {
    e.preventDefault()
    const grantee = target === 'person' ? { email: email.trim() } : { bandId }
    add.mutate({ ...grantee, role }, { onSuccess: () => { setEmail(''); setBandId('') } })
  }

  const error = fieldError(add.error, 'email') ?? fieldError(add.error, 'bandId') ?? (add.error ? errorMessage(add.error) : undefined)
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex rounded-full border border-white/15 bg-white/5 p-1" role="group" aria-label="Share with">
        {(['person', 'band'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={target === t}
            onClick={() => { setTarget(t); add.reset() }}
            className={['flex-1 rounded-full px-4 py-2 text-sm font-medium transition', target === t ? 'bg-white text-ink' : 'text-white/70 hover:text-white'].join(' ')}
          >
            {t === 'person' ? 'A person' : 'A whole band'}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {target === 'person' ? (
          <TextField className="flex-1" label="Email" type="email" placeholder="stand-in@example.com" value={email} onChange={(e) => setEmail(e.target.value)} error={error} autoComplete="off" />
        ) : (
          <Select
            className="flex-1"
            label="Band"
            value={bandId}
            onChange={(e) => setBandId(e.target.value)}
            error={error}
            hint={otherBands.length === 0 ? 'You can share with bands you’re in. Join or create one first.' : 'Everyone in it now, and whoever joins later.'}
          >
            <option value="">Choose a band</option>
            {otherBands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        )}
        <Select className="sm:w-32" label="Role" value={role} onChange={(e) => setRole(e.target.value as ShareRole)}>
          <option value="viewer">Viewer</option>
          <option value="editor">Editor</option>
        </Select>
      </div>
      <Button type="submit" disabled={add.isPending || (target === 'person' ? !email.trim() : !bandId)}>
        {add.isPending ? 'Sharing…' : 'Share'}
      </Button>
    </form>
  )
}
