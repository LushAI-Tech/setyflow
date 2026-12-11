import { useState } from 'react'
import type { SongCredit } from '../api/writers'
import { initials, nameHue } from '../lib/initials'
import { MusicIcon } from './icons'

/**
 * A song's thumbnail: its first writer's picture, or for now their initials
 * on a colour of their own. A song with no writers gets a music note.
 * `imageUrl` is ready for author pictures; until a writer has one, initials show.
 */
export function WriterAvatar({
  writers,
  imageUrl,
  size = 'md',
  className = '',
}: {
  writers: SongCredit[]
  imageUrl?: string | null
  size?: 'sm' | 'md'
  className?: string
}) {
  const [imageFailed, setImageFailed] = useState(false)
  const writer = writers[0]
  const names = writers.map((w) => w.name).join(', ')
  const box = [
    'grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold tracking-wide select-none',
    size === 'sm' ? 'size-9 text-xs' : 'size-11 text-sm',
    className,
  ].join(' ')

  if (!writer) {
    return (
      <span className={`${box} bg-white/10 text-white/45`} aria-hidden>
        <MusicIcon size={size === 'sm' ? 16 : 18} />
      </span>
    )
  }
  if (imageUrl && !imageFailed) {
    return <img src={imageUrl} alt={names} title={names} onError={() => setImageFailed(true)} className={`${box} object-cover`} />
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
