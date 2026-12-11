import { type Ref, useEffect, useRef, useState } from 'react'
import { Alert, Button, Dialog } from '@setlist/design-system'
import { type Band, useRemoveBandCover, useSetBandCover } from '../api/bands'
import { errorMessage } from '../lib/errors'
import { formatBytes, IMAGE_ACCEPT, type PreparedImage, prepareImage } from '../lib/image'
import { useConfirm } from '../lib/use-confirm'
import { ImageIcon, TrashIcon } from './icons'

/** Covers are 16:9, at most 1920 wide and 500 KB (the API refuses bigger ones). */
const COVER = { aspect: 16 / 9, maxWidth: 1920, maxBytes: 500 * 1024 }

interface Prepared {
  image: PreparedImage
  /** Object URL of the prepared image, for the preview. */
  url: string
  originalSize: number
}

/**
 * The band's 16:9 cover image. Owners and admins (`editable`) can upload one:
 * the picked image is cropped to 16:9 from the centre and compressed to at
 * most 500 KB in the browser, previewed, then uploaded. Without a cover,
 * others see nothing.
 */
export function BandCover({ band, editable }: { band: Band; editable: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [preparing, setPreparing] = useState(false)
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const remove = useRemoveBandCover(band.id)
  const confirm = useConfirm()

  // Free the preview's memory once it's closed or replaced.
  useEffect(() => () => {
    if (prepared) URL.revokeObjectURL(prepared.url)
  }, [prepared])

  async function pick(file: File | undefined) {
    if (!file) return
    setPickError(null)
    setPreparing(true)
    try {
      const image = await prepareImage(file, COVER)
      setPrepared({ image, url: URL.createObjectURL(image.blob), originalSize: file.size })
    } catch (error) {
      setPickError(error instanceof Error ? error.message : 'That image couldn’t be used.')
    } finally {
      setPreparing(false)
    }
  }

  const choose = () => input.current?.click()

  if (!band.coverImageUrl && !editable) return null

  return (
    <section className="mb-8 max-w-2xl">
      {band.coverImageUrl ? (
        <div className="group relative aspect-video overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04]">
          <img src={band.coverImageUrl} alt={`${band.name} cover`} className="size-full object-cover" />
          {editable && (
            <div className="absolute right-3 bottom-3 flex gap-2">
              <Button size="xs" variant="outline" icon={<ImageIcon />} onClick={choose} disabled={preparing} className="bg-black/50 backdrop-blur">
                {preparing ? 'Preparing…' : 'Change cover'}
              </Button>
              <Button
                size="xs"
                variant="outline"
                icon={<TrashIcon />}
                disabled={remove.isPending}
                className="bg-black/50 backdrop-blur"
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Remove the cover image?',
                    description: 'The band goes back to having no cover. You can upload a new one any time.',
                    confirmLabel: 'Remove cover',
                  })
                  if (ok) remove.mutate()
                }}
              >
                Remove
              </Button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={choose}
          disabled={preparing}
          className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-white/20 bg-white/[0.03] text-white/70 transition hover:border-white/40 hover:bg-white/[0.06] hover:text-white"
        >
          <ImageIcon size={28} />
          <span className="font-medium">{preparing ? 'Preparing image…' : 'Add a cover image'}</span>
          <span className="text-sm text-white/50">Wide (16:9) works best. JPEG, PNG or WebP.</span>
        </button>
      )}
      <ImageInput ref={input} onPick={pick} />
      {(pickError || remove.error) && <Alert className="mt-3">{pickError ?? errorMessage(remove.error)}</Alert>}

      {prepared && (
        <CoverPreviewDialog band={band} prepared={prepared} preparing={preparing} pickError={pickError} onPick={pick} onClose={() => setPrepared(null)} />
      )}
    </section>
  )
}

/** A hidden file picker for images, opened through its ref. */
function ImageInput({ ref, onPick }: { ref: Ref<HTMLInputElement>; onPick: (file: File | undefined) => void }) {
  return (
    <input
      ref={ref}
      type="file"
      accept={IMAGE_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => {
        onPick(e.target.files?.[0])
        // Picking the same file again should still fire a change.
        e.target.value = ''
      }}
    />
  )
}

function CoverPreviewDialog({
  band,
  prepared,
  preparing,
  pickError,
  onPick,
  onClose,
}: {
  band: Band
  prepared: Prepared
  preparing: boolean
  pickError: string | null
  onPick: (file: File | undefined) => void
  onClose: () => void
}) {
  const upload = useSetBandCover(band.id)
  // Its own picker: the page behind a modal dialog can't be interacted with.
  const input = useRef<HTMLInputElement>(null)
  const { image } = prepared
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="New cover image"
      description="Cropped to 16:9 from the centre. This is how it will look."
      footer={
        <>
          <Button variant="outline" onClick={() => input.current?.click()} disabled={upload.isPending || preparing}>
            {preparing ? 'Preparing…' : 'Choose another'}
          </Button>
          <Button onClick={() => upload.mutate(image.blob, { onSuccess: onClose })} disabled={upload.isPending}>
            {upload.isPending ? 'Uploading…' : 'Use as cover'}
          </Button>
        </>
      }
    >
      <ImageInput ref={input} onPick={onPick} />
      {(pickError || upload.error) && <Alert className="mb-4">{pickError ?? errorMessage(upload.error)}</Alert>}
      <img src={prepared.url} alt="Cover preview" className="aspect-video w-full rounded-2xl border border-white/10 object-cover" />
      <p className="mt-3 text-sm text-white/60">
        {image.width} × {image.height} · {formatBytes(image.blob.size)}
        {prepared.originalSize > image.blob.size && ` (compressed from ${formatBytes(prepared.originalSize)})`}
      </p>
    </Dialog>
  )
}
