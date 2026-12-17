import { type ReactNode, useRef, useState } from 'react'
import type { UseMutationResult } from '@tanstack/react-query'
import { Alert, Button } from '@setlist/design-system'
import { errorMessage } from '../lib/errors'
import { IMAGE_ACCEPT, prepareImage } from '../lib/image'
import { useConfirm } from '../lib/use-confirm'
import { ImageIcon, TrashIcon } from './icons'

/** Photos are square, 512 px and at most 200 KB: sharp at every size they're shown. */
const PHOTO = { aspect: 1, maxWidth: 512, maxBytes: 200 * 1024, minWidth: 128 }

/** A person's photo with buttons to upload, change and remove it. Saves at once. */
export function PhotoField({
  preview,
  hasPhoto,
  upload,
  remove,
  confirmRemove,
}: {
  preview: ReactNode
  hasPhoto: boolean
  upload: UseMutationResult<unknown, Error, Blob>
  remove: UseMutationResult<unknown, Error, void>
  confirmRemove: { title: string; description: string }
}) {
  const confirm = useConfirm()
  const input = useRef<HTMLInputElement>(null)
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)
  const busy = preparing || upload.isPending || remove.isPending
  const error = prepareError ?? (upload.error ? errorMessage(upload.error) : remove.error ? errorMessage(remove.error) : null)

  async function onFile(file: File | undefined) {
    if (!file) return
    setPrepareError(null)
    upload.reset()
    setPreparing(true)
    try {
      const { blob } = await prepareImage(file, PHOTO)
      upload.mutate(blob)
    } catch (e) {
      setPrepareError(e instanceof Error ? e.message : 'That image couldn’t be used.')
    } finally {
      setPreparing(false)
      // The same file can be picked again after an error.
      if (input.current) input.current.value = ''
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-5">
        <div className={busy ? 'animate-pulse' : ''}>{preview}</div>
        <div className="min-w-0 flex-1 basis-48 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<ImageIcon size={16} />} disabled={busy} onClick={() => input.current?.click()}>
              {preparing || upload.isPending ? 'Uploading…' : hasPhoto ? 'Change photo' : 'Upload photo'}
            </Button>
            {hasPhoto && (
              <Button
                size="sm"
                variant="outline"
                icon={<TrashIcon size={16} />}
                disabled={busy}
                onClick={async () => {
                  if (await confirm({ ...confirmRemove, confirmLabel: 'Remove photo' })) remove.mutate()
                }}
              >
                Remove
              </Button>
            )}
          </div>
          <p className="text-sm text-white/50">JPEG, PNG, WebP, GIF or AVIF. It’s cropped to a square.</p>
        </div>
        <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" aria-label="Choose a photo" onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      {error && <Alert className="mt-4">{error}</Alert>}
    </>
  )
}
