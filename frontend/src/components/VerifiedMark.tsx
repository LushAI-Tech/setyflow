/** The badge after a verified author's name: known to Setyflow, not just a name someone typed in. */
export function VerifiedMark({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Verified author" className={['inline-block shrink-0 align-[-0.15em] text-gold', className].join(' ')}>
      <title>Verified author</title>
      <path
        fill="currentColor"
        d="M12 2.8Q16.02 -0.36 17.41 4.56Q22.52 4.36 20.75 9.16Q25 12 20.75 14.84Q22.52 19.64 17.41 19.44Q16.02 24.36 12 21.2Q7.98 24.36 6.59 19.44Q1.48 19.64 3.25 14.84Q-1 12 3.25 9.16Q1.48 4.36 6.59 4.56Q7.98 -0.36 12 2.8Z"
      />
      <path fill="none" stroke="#1a0b3d" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="m8 12.3 2.7 2.7 5.3-5.6" />
    </svg>
  )
}
