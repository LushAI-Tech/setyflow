export type LogoProps = {
  /** Hide the wordmark and show only the bars. */
  markOnly?: boolean;
  className?: string;
};

const bars = [14, 26, 18, 30, 12, 22];

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      width="40"
      height="32"
      viewBox="0 0 40 32"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      {bars.map((h, i) => (
        <rect key={i} x={i * 7 + 1} y={(32 - h) / 2} width="4" height={h} rx="2" />
      ))}
    </svg>
  );
}

export function Logo({ markOnly = false, className }: LogoProps) {
  return (
    <span
      className={["inline-flex items-center gap-2.5 text-white", className]
        .filter(Boolean)
        .join(" ")}
    >
      <LogoMark />
      {!markOnly && (
        <span className="text-2xl font-semibold tracking-tight">Setyflow</span>
      )}
    </span>
  );
}
