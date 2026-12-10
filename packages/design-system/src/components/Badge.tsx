import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "violet" | "ember" | "gold" | "green";

const tones: Record<BadgeTone, string> = {
  neutral: "border-white/20 bg-white/10 text-white/80",
  violet: "border-violet/40 bg-violet/20 text-[#d9cfff]",
  ember: "border-ember/40 bg-ember/20 text-[#ffd2c2]",
  gold: "border-gold/40 bg-gold/15 text-[#ffe7a8]",
  green: "border-emerald-400/40 bg-emerald-400/15 text-emerald-200",
};

/** Small pill label: a status, role or tag. */
export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
