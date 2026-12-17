import { useState } from 'react'
import type { SongCredit } from '../api/writers'
import { initials, nameHue } from '../lib/initials'
import { MusicIcon } from './icons'

/**
 * A song's thumbnail: its first writer's photo, or their initials
 * on a colour of their own until they have one. A song with no writers gets a
 * music note.
 */
export function WriterAvatar({
  writers,
  size = 'md',
  className = '',
}: {
  writers: Pick<SongCredit, 'name' | 'photoUrl'>[]
  size?: 'sm' | 'md' | 'card' | 'lg'
  className?: string
}) {
  // The URL that failed, so a new photo is tried again.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const writer = writers[0]
  const imageUrl = writer?.photoUrl
  const names = writers.map((w) => w.name).join(', ')
  const box = [
    'grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold tracking-wide select-none',
    { sm: 'size-9 text-xs', md: 'size-11 text-sm', card: 'size-16 text-lg', lg: 'size-24 text-3xl' }[size],
    className,
  ].join(' ')

  if (!writer) {
    return (
      <span className={`${box} bg-white/10 text-white/45`} aria-hidden>
        <MusicIcon size={size === 'sm' ? 16 : 18} />
      </span>
    )
  }
  if (imageUrl && imageUrl !== failedUrl) {
    return <img src={imageUrl} alt={names} title={names} onError={() => setFailedUrl(imageUrl)} className={`${box} object-cover`} />
  }
  const hue = nameHue(writer.name)
  return (
    <span
      className={box}
      role="img"
      aria-label={names}
      title={names}
      style={{ backgroundColor: `hsl(${hue} 45% 30%)`, color: `hsl(${hue} 80% 88%)` }}
    >
      {initials(writer.name)}
    </span>
  )
}
