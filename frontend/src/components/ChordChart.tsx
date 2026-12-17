import { useMemo } from 'react'
import { chartWords, parseChordPro, semitonesBetween, transposeKey } from '../lib/music'

/**
 * Renders a ChordPro chart with each chord above the syllable it falls on.
 * `fromKey` is the key the chart is written in; `toKey` the key to show it in.
 */
export function ChordChart({
  source,
  fromKey,
  toKey,
  size = 'md',
}: {
  source: string
  fromKey?: string | null
  toKey?: string | null
  /** `print` is for paper: a fixed size, with verses kept whole across pages. */
  size?: 'md' | 'lg' | 'print'
}) {
  const shift = fromKey && toKey ? semitonesBetween(fromKey, toKey) : 0
  const chart = useMemo(() => parseChordPro(source, shift, toKey), [source, shift, toKey])

  return (
    <div className={['font-chart leading-snug wrap-anywhere', { md: 'text-base sm:text-lg', lg: 'text-[19px] sm:text-[1.625rem]', print: 'text-[12pt]' }[size]].join(' ')}>
      {chart.blocks.map((block, b) => (
        <section
          key={b}
          className={[
            size === 'print' ? 'mb-4 break-inside-avoid' : 'mb-5',
            block.kind === 'chorus' ? 'border-l-2 border-violet pl-4' : '',
            block.kind === 'tab' ? `font-mono text-[0.85em] text-white/80 ${size === 'print' ? 'whitespace-pre-wrap' : 'overflow-x-auto whitespace-pre'}` : '',
          ].join(' ')}
        >
          {(block.label || block.kind === 'chorus') && (
            <div className="mb-1 font-sans text-xs font-medium tracking-[0.2em] text-violet uppercase">
              {block.label ?? 'Chorus'}
            </div>
          )}
          {block.lines.map((line, l) => {
            if (line.kind === 'empty') return <div key={l} className="h-3" />
            if (line.kind === 'comment') {
              return (
                <div key={l} className="my-1 inline-block rounded-md bg-white/10 px-2 py-0.5 font-sans text-sm text-white/80 italic">
                  {line.text}
                </div>
              )
            }
            if (line.kind === 'section') return <div key={l}>{line.label}</div>
            const hasChords = line.segments.some((s) => s.chord)
            // Tabs only make sense unwrapped: their section scrolls sideways instead.
            if (block.kind === 'tab') return <div key={l}>{line.segments.map((s) => s.text).join('')}</div>
            if (!hasChords) return <div key={l} className="whitespace-pre-wrap">{line.segments.map((s) => s.text).join('')}</div>
            return (
              <div key={l} className="flex break-inside-avoid flex-wrap items-end">
                {chartWords(line.segments).map((word, w) => (
                  <span key={w} className="inline-flex max-w-full items-end">
                    {word.map((seg, s) => (
                      <span key={s} className="inline-flex min-w-0 flex-col whitespace-break-spaces">
                        <span className="mt-[0.5em] -mb-[0.2em] min-h-[1em] pr-2 text-[0.8em] leading-none font-semibold whitespace-pre text-gold">{seg.chord ?? ' '}</span>
                        <span>{seg.text || ' '}</span>
                      </span>
                    ))}
                  </span>
                ))}
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}

/** − key + control for transposing a chart on screen (doesn't change the song). */
export function TransposeControl({
  baseKey,
  value,
  onChange,
}: {
  baseKey: string
  value: string
  onChange: (key: string) => void
}) {
  const shift = semitonesBetween(baseKey, value)
  const btn = 'grid size-9 place-items-center rounded-full text-lg transition hover:bg-white/15'
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/5 p-1" role="group" aria-label="Transpose">
      <button type="button" className={btn} aria-label="Down a semitone" onClick={() => onChange(transposeKey(value, -1))}>
        −
      </button>
      <span className="min-w-20 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {value}
        {shift !== 0 && <span className="ml-1 text-white/55">({shift > 0 ? `+${shift}` : shift})</span>}
      </span>
      <button type="button" className={btn} aria-label="Up a semitone" onClick={() => onChange(transposeKey(value, 1))}>
        +
      </button>
    </div>
  )
}
