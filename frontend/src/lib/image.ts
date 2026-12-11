/** Image types the API accepts; others are refused before upload. */
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif'

export interface Crop {
  x: number
  y: number
  width: number
  height: number
}

/** The largest centred area of a `width`×`height` image with the given aspect ratio (width / height). */
export function centerCrop(width: number, height: number, aspect: number): Crop {
  if (width / height > aspect) {
    // Too wide: keep the full height, trim the sides.
    const w = Math.round(height * aspect)
    return { x: Math.floor((width - w) / 2), y: 0, width: w, height }
  }
  // Too tall (or exact): keep the full width, trim top and bottom.
  const h = Math.round(width / aspect)
  return { x: 0, y: Math.floor((height - h) / 2), width, height: h }
}

/** JPEG qualities tried in turn, best first, until the image fits. */
export const JPEG_QUALITIES = [0.9, 0.84, 0.78, 0.72, 0.66, 0.6, 0.54]

export interface PreparedImage {
  blob: Blob
  width: number
  height: number
}

/**
 * Crops `file` to `aspect` from the centre, scales it to at most `maxWidth`,
 * and encodes it as a JPEG of at most `maxBytes`: the best quality that fits,
 * then smaller sizes if even the lowest quality is too big. Throws when the
 * browser can't read the file as an image.
 */
export async function prepareImage(
  file: Blob,
  { aspect, maxWidth, maxBytes, minWidth = 480 }: { aspect: number; maxWidth: number; maxBytes: number; minWidth?: number },
): Promise<PreparedImage> {
  let bitmap: ImageBitmap
  try {
    // Turned upright from the photo's EXIF orientation.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('That file couldn’t be read as an image. Try a JPEG, PNG or WebP.')
  }
  try {
    const crop = centerCrop(bitmap.width, bitmap.height, aspect)
    const canvas = document.createElement('canvas')
    let width = Math.min(crop.width, maxWidth)
    for (;;) {
      const height = Math.round(width / aspect)
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('This browser can’t prepare images.')
      // JPEG has no transparency: transparent parts become black, not random.
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
      for (const quality of JPEG_QUALITIES) {
        const blob = await toBlob(canvas, quality)
        if (blob.size <= maxBytes) return { blob, width, height }
      }
      if (width <= minWidth) throw new Error('This image couldn’t be made small enough. Try a simpler picture.')
      width = Math.max(minWidth, Math.round(width * 0.8))
    }
  } finally {
    bitmap.close()
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image couldn’t be encoded.'))), 'image/jpeg', quality),
  )
}

/** "312 KB", "1.4 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
