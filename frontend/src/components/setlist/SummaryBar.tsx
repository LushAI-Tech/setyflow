import type { ReactNode } from 'react'
import type { Setlist } from '../../api/setlists'
import { formatLength } from '../../lib/music'

/** Show length against the target, songs count and what's still unknown. */
/** Length, songs and target, with `action` (Live mode) on the right. */
export function SummaryBar({ setlist, action }: { setlist: Setlist; action?: ReactNode }) {
  const { totalDurationSec, songCount, unknownCount } = setlist.summary
  const target = setlist.targetDurationSec
  const ratio = target ? totalDurationSec / target : null
  const over = ratio !== null && ratio > 1.05
  const diff = target ? totalDurationSec - target : 0

  return (
    <div className="mb-6 rounded-3xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4 sm:items-center sm:gap-x-8 sm:gap-y-3">
        <Stat label="Length" value={formatLength(totalDurationSec)} extra={unknownCount > 0 ? `+ ${unknownCount} without a length` : undefined} />
        <Stat label="Songs" value={String(songCount)} />
        {target != null && (
          <Stat
            label="Target"
            value={formatLength(target)}
            extra={Math.abs(diff) < 60 ? 'right on time' : diff > 0 ? `${formatLength(diff)} over` : `${formatLength(-diff)} to fill`}
            tone={over ? 'ember' : undefined}
          />
        )}
        {action && <div className="w-full sm:ml-auto sm:w-auto">{action}</div>}
      </div>
      {ratio !== null && (
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="Length against target" aria-valuemin={0} aria-valuemax={target!} aria-valuenow={totalDurationSec}>
          <div
            className={['h-full rounded-full transition-all', over ? 'bg-ember' : 'bg-gradient-to-r from-violet to-gold'].join(' ')}
            style={{ width: `${Math.min(ratio, 1) * 100}%` }}
          />
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, extra, tone }: { label: string; value: string; extra?: string; tone?: 'ember' }) {
  return (
    <div>
      <div className="text-[11px] tracking-wider text-white/50 uppercase">{label}</div>
      <div className="text-xl font-medium tabular-nums sm:text-2xl">
        {value}
        {extra && <span className={['block text-xs font-normal sm:ml-2 sm:inline sm:text-sm', tone === 'ember' ? 'text-[#ffb39a]' : 'text-white/55'].join(' ')}>{extra}</span>}
      </div>
    </div>
  )
}
