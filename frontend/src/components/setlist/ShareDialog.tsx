import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Dialog, IconButton, Select, TextField } from '@setlist/design-system'
import { bandsQueryOptions } from '../../api/bands'
import {
  type MemberAccess,
  membersQueryOptions,
  type Setlist,
  type SetlistPeople,
  type SetlistShare,
  sharesQueryOptions,
  useAddShare,
  useLeaveSetlist,
  useRemovePublicLink,
  useRemoveShare,
  useSetPublicLink,
  useSetMemberAccess,
  useSetMemberDefault,
  useUpdateShare,
} from '../../api/setlists'
import { useAuthStore } from '../../stores/auth-store'
import { CopyIcon, GlobeIcon, UndoIcon, TrashIcon, UsersIcon } from '../icons'
import { Avatar } from '../UserMenu'
import { errorMessage, fieldError } from '../../lib/errors'
import { publicSetlistPath } from '../../lib/setlist-format'
import { useConfirm } from '../../lib/use-confirm'

type ShareRole = 'editor' | 'viewer'

/** Access changes waiting for Save. Each holds only what differs from the server. */
interface Draft {
  memberDefault?: MemberAccess
  /** A member's own access; `null` back to the default. */
  members: Record<string, MemberAccess | null>
  shareRoles: Record<string, ShareRole>
  removed: string[]
}
const EMPTY: Draft = { members: {}, shareRoles: {}, removed: [] }
const changeCount = (d: Draft) => (d.memberDefault ? 1 : 0) + Object.keys(d.members).length + Object.keys(d.shareRoles).length + d.removed.length

/**
 * Everyone who has the setlist, and what they may do: the access list. The
 * owner decides what the band's members get (all of them, or one by one), and
 * shares with guests: a person by email, or a whole other band. Role changes
 * and removals wait for Save; adding a guest is its own action. Others see
 * who has access, and guests can leave.
 */
export function ShareDialog({ setlist, onClose }: { setlist: Setlist; onClose: () => void }) {
  const shares = useQuery(sharesQueryOptions(setlist.id))
  const people = useQuery(membersQueryOptions(setlist.id))
  const me = useAuthStore((s) => s.user)
  const isOwner = setlist.myRole === 'owner'
  const setDefault = useSetMemberDefault(setlist.id)
  const setAccess = useSetMemberAccess(setlist.id)
  const updateShare = useUpdateShare(setlist.id)
  const removeShare = useRemoveShare(setlist.id)
  const leave = useLeaveSetlist(setlist.id)
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)
  const changes = changeCount(draft)

  // A choice back at the saved value is no longer a change.
  const stageDefault = (value: MemberAccess) =>
    setDraft((d) => ({ ...d, memberDefault: value === people.data?.memberAccess ? undefined : value }))
  const stageMember = (userId: string, saved: MemberAccess | null, value: MemberAccess | null) =>
    setDraft((d) => {
      const members = { ...d.members }
      if (value === saved) delete members[userId]
      else members[userId] = value
      return { ...d, members }
    })
  const stageShareRole = (share: SetlistShare, value: ShareRole) =>
    setDraft((d) => {
      const shareRoles = { ...d.shareRoles }
      if (value === share.role) delete shareRoles[share.id]
      else shareRoles[share.id] = value
      return { ...d, shareRoles }
    })
  const toggleRemoved = (shareId: string) =>
    setDraft((d) => ({ ...d, removed: d.removed.includes(shareId) ? d.removed.filter((id) => id !== shareId) : [...d.removed, shareId] }))

  async function save() {
    setSaving(true)
    setSaveError(null)
    try {
      if (draft.memberDefault) await setDefault.mutateAsync(draft.memberDefault)
      for (const [userId, access] of Object.entries(draft.members)) await setAccess.mutateAsync({ userId, access })
      for (const [shareId, role] of Object.entries(draft.shareRoles)) {
        if (!draft.removed.includes(shareId)) await updateShare.mutateAsync({ shareId, role })
      }
      for (const shareId of draft.removed) await removeShare.mutateAsync(shareId)
      setDraft(EMPTY)
      onClose()
    } catch (error) {
      // What saved stays saved (the lists show it); the rest waits for another try.
      setSaveError(error)
    } finally {
      setSaving(false)
    }
  }

  async function close() {
    if (changes && !(await confirm({ title: 'Discard your changes?', description: `${changes} access ${changes === 1 ? 'change hasn’t' : 'changes haven’t'} been saved.`, confirmLabel: 'Discard' }))) return
    onClose()
  }

  return (
    <Dialog
      open
      onClose={() => void close()}
      size="lg"
      title={isOwner ? 'Share & access' : 'People with access'}
      description={isOwner ? 'Who can open this setlist, and what they can do with it.' : 'Who can open this setlist.'}
      footer={
        isOwner ? (
          <>
            <span className="mr-auto self-center text-sm text-white/55" role="status">
              {changes ? `${changes} unsaved ${changes === 1 ? 'change' : 'changes'}` : 'No changes'}
            </span>
            <Button variant="outline" onClick={() => void close()} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={!changes || saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </>
        ) : undefined
      }
    >
      {people.isPending ? (
        <p className="text-sm text-white/55">Loading…</p>
      ) : people.isError ? (
        <Alert>{errorMessage(people.error)}</Alert>
      ) : (
        <PeopleSection people={people.data} isOwner={isOwner} draft={draft} onDefault={stageDefault} onMember={stageMember} />
      )}

      {isOwner && <PublicLinkSection setlist={setlist} />}

      <h3 className="mt-7 mb-1 text-sm font-semibold tracking-wide text-white/80 uppercase">Guests</h3>
      <p className="mb-4 text-sm text-white/50">
        {setlist.band ? 'Stand-ins and other bands.' : 'People and bands you play with.'} Guests see this setlist only, not your other setlists or song library.
      </p>
      {isOwner && <AddShareForm setlist={setlist} />}

      {leave.error != null && <Alert className="mt-4">{errorMessage(leave.error)}</Alert>}

      <h3 className="mt-5 mb-2 text-sm font-medium text-white/60">Shared with</h3>
      {shares.isPending ? (
        <p className="text-sm text-white/55">Loading…</p>
      ) : shares.isError ? (
        <Alert>{errorMessage(shares.error)}</Alert>
      ) : shares.data.length === 0 ? (
        <p className="text-sm text-white/55">No guests yet.</p>
      ) : (
        <ul className="divide-y divide-white/10">
          {shares.data.map((share) => {
            const mine = share.user?.id === me?.id
            return (
              <ShareRow
                key={share.id}
                share={share}
                editable={isOwner}
                mine={mine}
                role={draft.shareRoles[share.id] ?? share.role}
                removed={draft.removed.includes(share.id)}
                onRole={(role) => stageShareRole(share, role)}
                onRemove={async () => {
                  if (isOwner) return toggleRemoved(share.id)
                  // A guest leaving acts at once: it's their own access, not the owner's list.
                  if (await confirm({ title: 'Leave this setlist?', description: 'You’ll need to be invited again to see it.', confirmLabel: 'Leave setlist' })) {
                    leave.mutate(share.id, { onSuccess: () => navigate('/', { replace: true }) })
                  }
                }}
              />
            )
          })}
        </ul>
      )}

      {saveError != null && <Alert className="mt-4">Some changes weren’t saved: {errorMessage(saveError)}</Alert>}
    </Dialog>
  )
}

function ShareRow({
  share,
  editable,
  mine,
  role,
  removed,
  onRole,
  onRemove,
}: {
  share: SetlistShare
  editable: boolean
  mine: boolean
  role: ShareRole
  removed: boolean
  onRole: (role: ShareRole) => void
  onRemove: () => void
}) {
  const name = share.user ? share.user.displayName : share.band!.name
  const changed = role !== share.role
  return (
    <li className="flex items-center gap-3 py-3">
      <div className={['grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-medium', removed ? 'opacity-40' : ''].join(' ')}>
        {share.band ? <UsersIcon size={16} /> : name.slice(0, 1).toUpperCase()}
      </div>
      <div className={['min-w-0 flex-1', removed ? 'opacity-50' : ''].join(' ')}>
        <div className={['truncate font-medium', removed ? 'line-through' : ''].join(' ')}>
          {name} {mine && <span className="text-white/50">(you)</span>}
        </div>
        <div className="truncate text-sm text-white/55">{removed ? 'Removed when you save' : share.user ? share.user.email : 'Whole band'}</div>
      </div>
      {editable ? (
        <Select
          aria-label={`Role of ${name}`}
          className={['w-32', changed ? 'rounded-full ring-1 ring-gold/60' : ''].join(' ')}
          value={role}
          disabled={removed}
          onChange={(e) => onRole(e.target.value as ShareRole)}
        >
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </Select>
      ) : (
        <Badge tone={share.role === 'editor' ? 'gold' : 'neutral'}>{share.role}</Badge>
      )}
      {(editable || mine) && (
        <IconButton
          label={mine && !editable ? 'Leave setlist' : removed ? `Keep ${name}` : `Stop sharing with ${name}`}
          tone={removed ? undefined : 'danger'}
          onClick={onRemove}
        >
          {removed ? <UndoIcon /> : <TrashIcon />}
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
        {add.isPending ? 'Adding…' : 'Add guest'}
      </Button>
    </form>
  )
}

const ACCESS_LABEL: Record<MemberAccess, string> = { editor: 'Can edit', viewer: 'Can view', none: 'No access' }
const BAND_ROLE_LABEL = { owner: 'Band owner', admin: 'Band admin', member: 'Member' } as const
const roleAccess = (role: string | null): MemberAccess => (role === 'editor' ? 'editor' : role === 'viewer' ? 'viewer' : 'none')

/**
 * The people who get the setlist without a share: a personal setlist's owner,
 * or the band's members. The owner sets what members can do, by default and
 * one by one (staged until Save); the band's owners and admins always own it.
 */
function PeopleSection({
  people: p,
  isOwner,
  draft,
  onDefault,
  onMember,
}: {
  people: SetlistPeople
  isOwner: boolean
  draft: Draft
  onDefault: (value: MemberAccess) => void
  onMember: (userId: string, saved: MemberAccess | null, value: MemberAccess | null) => void
}) {
  const me = useAuthStore((s) => s.user)

  if (!p.band) {
    return (
      <section aria-label="Owner">
        <h3 className="mb-2 text-sm font-semibold tracking-wide text-white/80 uppercase">Owner</h3>
        {p.owner && (
          <ul>
            <PersonRow person={p.owner} you={p.owner.id === me?.id} detail="Personal setlist" badge={<Badge tone="gold">Owner</Badge>} />
          </ul>
        )}
      </section>
    )
  }

  const savedDefault = p.memberAccess ?? 'editor'
  const shownDefault = draft.memberDefault ?? savedDefault
  return (
    <section aria-label={`${p.band.name} members`}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold tracking-wide text-white/80 uppercase">With the band</h3>
          <p className="text-sm text-white/50">Everyone in {p.band.name}. Band owners and admins always own its setlists.</p>
        </div>
        {isOwner ? (
          <Select
            label="Members can"
            className={['w-40', draft.memberDefault ? 'rounded-full ring-1 ring-gold/60' : ''].join(' ')}
            value={shownDefault}
            onChange={(e) => onDefault(e.target.value as MemberAccess)}
          >
            <option value="editor">Edit</option>
            <option value="viewer">View</option>
            <option value="none">No access</option>
          </Select>
        ) : (
          <Badge>Members: {ACCESS_LABEL[savedDefault].toLowerCase()}</Badge>
        )}
      </div>
      <ul className="divide-y divide-white/10">
        {p.members.map((m) => {
          const name = m.user.displayName
          const fixed = m.bandRole !== 'member'
          const staged = m.user.id in draft.members
          const override = staged ? draft.members[m.user.id] : m.override
          // What they'd have once saved: their own access, else the (possibly changed) default.
          const access: MemberAccess = isOwner ? (override ?? shownDefault) : roleAccess(m.role)
          const control = fixed ? (
            <Badge tone="gold">Owner</Badge>
          ) : isOwner ? (
            <Select
              aria-label={`Access of ${name}`}
              className={['w-52', staged ? 'rounded-full ring-1 ring-gold/60' : ''].join(' ')}
              value={override ?? 'default'}
              onChange={(e) => onMember(m.user.id, m.override, e.target.value === 'default' ? null : (e.target.value as MemberAccess))}
            >
              <option value="default">Default ({ACCESS_LABEL[shownDefault].toLowerCase()})</option>
              <option value="editor">Can edit</option>
              <option value="viewer">Can view</option>
              <option value="none">No access</option>
            </Select>
          ) : (
            <Badge tone={access === 'editor' ? 'gold' : 'neutral'}>{ACCESS_LABEL[access]}</Badge>
          )
          return (
            <PersonRow
              key={m.user.id}
              person={m.user}
              you={m.user.id === me?.id}
              detail={[BAND_ROLE_LABEL[m.bandRole], m.user.email].filter(Boolean).join(' · ')}
              muted={!fixed && access === 'none'}
              badge={control}
            />
          )
        })}
      </ul>
    </section>
  )
}

function PersonRow({ person, you, detail, badge, muted }: { person: { displayName: string; avatarUrl: string | null }; you: boolean; detail: string; badge: ReactNode; muted?: boolean }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <div className={muted ? 'opacity-40' : ''}>
        <Avatar name={person.displayName} url={person.avatarUrl} size={36} />
      </div>
      <div className={['min-w-0 flex-1', muted ? 'opacity-60' : ''].join(' ')}>
        <div className="truncate font-medium">
          {person.displayName} {you && <span className="text-white/50">(you)</span>}
        </div>
        <div className="truncate text-sm text-white/55">{detail}</div>
      </div>
      {badge}
    </li>
  )
}

/**
 * The read-only public link: anyone who has it can open the setlist without
 * signing in. Acts at once (not with Save): it hands out or retires a link.
 */
function PublicLinkSection({ setlist }: { setlist: Setlist }) {
  const create = useSetPublicLink(setlist.id)
  const remove = useRemovePublicLink(setlist.id)
  const confirm = useConfirm()
  const [copied, setCopied] = useState(false)
  const token = setlist.publicToken
  const url = token ? new URL(publicSetlistPath(token, setlist.name), window.location.origin).href : null
  const busy = create.isPending || remove.isPending
  const error = create.error ?? remove.error

  async function copy() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard access: the field is selected so it can be copied by hand.
      document.getElementById('public-link')?.focus()
    }
  }

  return (
    <section className="mt-7" aria-labelledby="public-link-heading">
      <h3 id="public-link-heading" className="mb-1 flex items-center gap-2 text-sm font-semibold tracking-wide text-white/80 uppercase">
        <GlobeIcon size={16} /> Public link
      </h3>
      <p className="mb-3 text-sm text-white/50">
        {url
          ? 'Anyone with this link can view the running order, keys and charts, without signing in. They can’t change anything or see who has access.'
          : 'Anyone with the link can view the running order, keys and charts, without signing in. Handy for a stand-in, the sound engineer or the venue.'}
      </p>
      {url ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              id="public-link"
              readOnly
              value={url}
              aria-label="Public link"
              onFocus={(e) => e.target.select()}
              className="h-11 min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-4 text-sm text-white/85 outline-none focus:border-violet"
            />
            <Button icon={<CopyIcon size={16} />} onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="rounded-full px-3 py-1.5 text-sm text-violet hover:bg-white/10">
              Open
            </a>
            <button
              type="button"
              disabled={busy}
              className="rounded-full px-3 py-1.5 text-sm text-white/70 hover:bg-white/10 disabled:opacity-50"
              onClick={async () => {
                if (await confirm({ title: 'Make a new link?', description: 'The current link stops working. Send the new one to whoever should still see the setlist.', confirmLabel: 'New link', tone: 'default' })) create.mutate()
              }}
            >
              New link
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded-full px-3 py-1.5 text-sm text-[#ffb39a] hover:bg-white/10 disabled:opacity-50"
              onClick={async () => {
                if (await confirm({ title: 'Turn off the public link?', description: 'Anyone using it loses access. People and bands you shared with keep theirs.', confirmLabel: 'Turn off' })) remove.mutate()
              }}
            >
              Turn off
            </button>
          </div>
        </div>
      ) : (
        <Button variant="outline" icon={<GlobeIcon size={16} />} disabled={busy} onClick={() => create.mutate()}>
          {create.isPending ? 'Creating…' : 'Create public link'}
        </Button>
      )}
      {error != null && <Alert className="mt-3">{errorMessage(error)}</Alert>}
    </section>
  )
}
