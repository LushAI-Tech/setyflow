import { Alert, Button, Dialog } from '@setlist/design-system'
import { type Band, useRemoveInviteLink, type useSetInviteLink } from '../api/bands'
import { errorMessage } from '../lib/errors'
import { bandInvitePath } from '../lib/setlist-format'
import { useConfirm } from '../lib/use-confirm'
import { CopyLink } from './CopyLink'
import { ShareIcon } from './icons'

/** Owner/admin: the band's invite link. `create` is the page's, which starts it as it opens this. */
export function InviteLinkDialog({ band, create, onClose }: { band: Band; create: ReturnType<typeof useSetInviteLink>; onClose: () => void }) {
  const remove = useRemoveInviteLink(band.id)
  const confirm = useConfirm()
  const url = band.inviteToken ? new URL(bandInvitePath(band.inviteToken, band.name), window.location.origin).href : null
  const busy = create.isPending || remove.isPending
  const error = create.error ?? remove.error

  return (
    <Dialog
      open
      onClose={onClose}
      title="Invite with a link"
      description={`Anyone with this link can join ${band.name} as a member, and edit its songs and setlists. New people sign up first.`}
      footer={<Button variant="outline" onClick={onClose}>Done</Button>}
    >
      {error && <Alert className="mb-4">{errorMessage(error)}</Alert>}
      {url ? (
        <div className="space-y-3">
          <CopyLink url={url} label="Invite link" />
          <div className="flex flex-wrap gap-2">
            {/* Phones: straight to WhatsApp, Messages… */}
            {'share' in navigator && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-violet hover:bg-white/10"
                onClick={() => {
                  // Rejects when they close the share sheet.
                  navigator.share({ title: `Join ${band.name} on Setyflow`, url }).catch(() => {})
                }}
              >
                <ShareIcon size={14} /> Send
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              className="rounded-full px-3 py-1.5 text-sm text-white/70 hover:bg-white/10 disabled:opacity-50"
              onClick={async () => {
                if (await confirm({ title: 'Make a new link?', description: 'The current link stops working. People who already joined stay in the band.', confirmLabel: 'New link', tone: 'default' })) create.mutate()
              }}
            >
              New link
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded-full px-3 py-1.5 text-sm text-[#ffb39a] hover:bg-white/10 disabled:opacity-50"
              onClick={async () => {
                if (await confirm({ title: 'Turn off the invite link?', description: 'Nobody can join with it anymore. People who already joined stay in the band.', confirmLabel: 'Turn off' })) remove.mutate()
              }}
            >
              Turn off
            </button>
          </div>
        </div>
      ) : create.isPending ? (
        <p role="status" className="text-sm text-white/60">Creating the link…</p>
      ) : (
        <Button variant="outline" disabled={busy} onClick={() => create.mutate()}>Create invite link</Button>
      )}
    </Dialog>
  )
}
