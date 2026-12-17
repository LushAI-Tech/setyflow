import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, buttonClasses, Dialog, IconButton, Select, TextField } from '@setlist/design-system'
import {
  type Band,
  type BandMember,
  BAND_THEMES,
  type BandTheme,
  bandPeople,
  bandQueryOptions,
  bandThemeLabel,
  canManageBand,
  useAddBandMember,
  useDeleteBand,
  useRemoveBandMember,
  useSetInviteLink,
  useUpdateBand,
  useUpdateBandMember,
} from '../api/bands'
import type { PersonCandidate } from '../api/people'
import { PageHeader } from '../components/AppShell'
import { BandCover } from '../components/BandCover'
import { EditIcon, PlusIcon, ShareIcon, TrashIcon } from '../components/icons'
import { InviteLinkDialog } from '../components/InviteLinkDialog'
import { PersonPicker } from '../components/PersonPicker'
import { BackLink, PageError, PageLoading } from '../components/QueryStates'
import { ThemePicker } from '../components/ThemePicker'
import { Avatar } from '../components/UserMenu'
import { errorMessage, fieldError } from '../lib/errors'
import { useAuthStore } from '../stores/auth-store'
import { useConfirm } from '../lib/use-confirm'

export function BandPage() {
  const { bandId = '' } = useParams()
  const band = useQuery(bandQueryOptions(bandId))
  const me = useAuthStore((s) => s.user)
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [inviting, setInviting] = useState(false)
  const createInvite = useSetInviteLink(bandId)
  const remove = useRemoveBandMember(bandId)
  const deleteBand = useDeleteBand(bandId)
  const confirm = useConfirm()
  const navigate = useNavigate()

  if (band.isPending) return <PageLoading />
  if (band.isError) return <PageError error={band.error} retry={() => band.refetch()} notFoundLabel="band" />
  const b = band.data
  const manager = canManageBand(b.myRole)

  return (
    <>
      <BackLink to="/my-bands">My Bands</BackLink>
      <PageHeader
        eyebrow="Band"
        title={b.name}
        description={`${bandThemeLabel(b.theme)} · ${b.members.length} ${b.members.length === 1 ? 'member' : 'members'} · you’re ${b.myRole === 'member' ? 'a member' : `the ${b.myRole}`}`}
        actions={
          <>
            <Link to={`/my-songs?band=${b.id}`} className={buttonClasses({ variant: 'outline' })}>Songs</Link>
            {manager && (
              <Button variant="outline" icon={<EditIcon />} onClick={() => setRenaming(true)}>
                Edit
              </Button>
            )}
          </>
        }
      />

      <BandCover band={b} editable={manager} />

      {(remove.error || deleteBand.error) && <Alert className="mb-6">{errorMessage(remove.error ?? deleteBand.error)}</Alert>}

      <section className="rounded-3xl border border-white/10 bg-white/[0.04]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-white/10 px-5 py-4">
          <h2 className="font-medium">Members</h2>
          {manager && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                icon={<ShareIcon size={16} />}
                onClick={() => {
                  setInviting(true)
                  if (!b.inviteToken && !createInvite.isPending) createInvite.mutate()
                }}
              >
                Invite with link
              </Button>
              <Button size="sm" icon={<PlusIcon />} onClick={() => setAdding(true)}>
                Add member
              </Button>
            </div>
          )}
        </div>
        <ul className="divide-y divide-white/10">
          {b.members.map((m) => (
            <MemberRow key={m.userId} band={b} member={m} isMe={m.userId === me?.id} onRemove={async () => {
              const self = m.userId === me?.id
              const ok = await confirm(
                self
                  ? { title: `Leave ${b.name}?`, description: 'You’ll lose access to its songs and setlists.', confirmLabel: 'Leave band' }
                  : { title: `Remove ${m.displayName} from ${b.name}?`, description: `They’ll lose access to its songs and setlists.${b.inviteToken ? ' The invite link still works: make a new one if they shouldn’t rejoin.' : ''}`, confirmLabel: 'Remove member' },
              )
              if (ok) {
                remove.mutate({ userId: m.userId, self }, { onSuccess: () => self && navigate('/my-bands', { replace: true }) })
              }
            }} />
          ))}
        </ul>
      </section>

      {b.myRole === 'owner' && (
        <section className="mt-10 rounded-3xl border border-ember/30 p-5">
          <h2 className="font-medium">Delete band</h2>
          <p className="mt-1 text-sm text-white/65">Deletes the band with all its songs and setlists, for everyone. This can’t be undone.</p>
          <Button
            variant="outline"
            className="mt-4"
            icon={<TrashIcon />}
            disabled={deleteBand.isPending}
            onClick={async () => {
              if (
                await confirm({
                  title: `Delete ${b.name}?`,
                  description: 'This deletes the band with all its songs and setlists, for everyone. It can’t be undone.',
                  confirmLabel: 'Delete band',
                  requireText: b.name,
                })
              ) {
                deleteBand.mutate(undefined, { onSuccess: () => navigate('/my-bands', { replace: true }) })
              }
            }}
          >
            Delete {b.name}
          </Button>
        </section>
      )}

      {adding && <AddMemberDialog band={b} onClose={() => setAdding(false)} />}
      {inviting && <InviteLinkDialog band={b} create={createInvite} onClose={() => setInviting(false)} />}
      {renaming && <EditBandDialog band={b} onClose={() => setRenaming(false)} />}
    </>
  )
}

function MemberRow({ band, member, isMe, onRemove }: { band: Band; member: BandMember; isMe: boolean; onRemove: () => void }) {
  const update = useUpdateBandMember(band.id)
  // Mirrors the API: owner manages everyone else; admins manage plain members.
  const canChange = !isMe && member.role !== 'owner' && (band.myRole === 'owner' || (band.myRole === 'admin' && member.role === 'member'))
  const canRemove = isMe ? member.role !== 'owner' : canChange

  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4">
      <Avatar name={member.displayName} url={member.avatarUrl} size={40} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {member.displayName} {isMe && <span className="text-white/50">(you)</span>}
        </div>
        <div className="truncate text-sm text-white/55">{member.email}</div>
      </div>
      {canChange && band.myRole === 'owner' ? (
        <Select
          aria-label={`Role of ${member.displayName}`}
          className="w-36"
          value={member.role}
          disabled={update.isPending}
          onChange={(e) => update.mutate({ userId: member.userId, role: e.target.value as 'admin' | 'member' })}
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </Select>
      ) : (
        <Badge tone={member.role === 'member' ? 'neutral' : 'gold'}>{member.role}</Badge>
      )}
      {canRemove && (
        <IconButton label={isMe ? 'Leave band' : `Remove ${member.displayName}`} tone="danger" onClick={onRemove}>
          <TrashIcon />
        </IconButton>
      )}
    </li>
  )
}

function AddMemberDialog({ band, onClose }: { band: Band; onClose: () => void }) {
  const [person, setPerson] = useState<PersonCandidate | null>(null)
  const [role, setRole] = useState<'member' | 'admin'>('member')
  const add = useAddBandMember(band.id)
  const addButton = useRef<HTMLButtonElement>(null)

  // Picked someone: Enter adds them.
  useEffect(() => {
    if (person) addButton.current?.focus()
  }, [person])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (person) add.mutate({ userId: person.userId, role }, { onSuccess: onClose })
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Add to ${band.name}`}
      description="They need a Setyflow account. Members can edit the band’s songs and setlists; admins can also manage members."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button ref={addButton} type="submit" form="member-form" disabled={!person || add.isPending}>
            {add.isPending ? 'Adding…' : 'Add member'}
          </Button>
        </>
      }
    >
      <form id="member-form" onSubmit={submit} className="space-y-4">
        {add.error && <Alert>{fieldError(add.error, 'email') ?? errorMessage(add.error)}</Alert>}
        <PersonPicker
          source={bandPeople(band.id)}
          addedText="is already in this band."
          autoFocus
          suggestAtOnce
          value={person}
          onChange={(next) => {
            setPerson(next)
            add.reset()
          }}
        />
        {band.myRole === 'owner' && (
          <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </Select>
        )}
      </form>
    </Dialog>
  )
}

/** Owner/admin: the band's name and theme. */
function EditBandDialog({ band, onClose }: { band: Band; onClose: () => void }) {
  const [name, setName] = useState(band.name)
  const [theme, setTheme] = useState<BandTheme>(band.theme)
  const rename = useUpdateBand(band.id)
  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit band"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="rename-form" disabled={!name.trim() || rename.isPending}>Save</Button>
        </>
      }
    >
      <form id="rename-form" className="space-y-5" onSubmit={(e) => { e.preventDefault(); rename.mutate({ name: name.trim(), theme }, { onSuccess: onClose }) }}>
        <TextField label="Band name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={100}
          error={fieldError(rename.error, 'name') ?? (rename.error && !fieldError(rename.error, 'theme') ? errorMessage(rename.error) : undefined)} />
        <ThemePicker options={BAND_THEMES} value={theme} onChange={setTheme} hint="What the band plays. Pick Any if it covers several themes." error={fieldError(rename.error, 'theme')} />
      </form>
    </Dialog>
  )
}
