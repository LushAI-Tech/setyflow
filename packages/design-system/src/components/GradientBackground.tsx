/**
 * Full-bleed violet/ember gradient with soft light blobs and film grain.
 * Place inside a `relative overflow-hidden` container.
 */
export function GradientBackground({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={["pointer-events-none absolute inset-0", className]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Base gradient */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_30%,#5b2bd6_0%,transparent_55%),radial-gradient(ellipse_at_80%_90%,#4a0f6b_0%,transparent_60%),linear-gradient(135deg,#3b1aa8_0%,#2a0d5e_45%,#3a0a45_100%)]" />
      {/* Warm ember glow */}
      <div className="absolute top-[10%] left-[38%] h-[640px] w-[640px] rounded-full bg-[radial-gradient(circle,#ff7a3d_0%,#e2504a_35%,transparent_70%)] opacity-80 blur-3xl" />
      {/* Violet arc */}
      <div className="absolute top-[18%] left-[30%] h-[520px] w-[520px] rounded-full border-[40px] border-violet/40 blur-2xl" />
      {/* Right edge glow */}
      <div className="absolute top-[18%] -right-40 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,#ff8a5c_0%,transparent_65%)] opacity-60 blur-2xl" />
      {/* Bottom darken */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#24083f] via-[#24083f]/60 to-transparent" />
      <div className="grain absolute inset-0" />
    </div>
  );
}

/** Neon ring motif used behind hero visuals. Fills its positioned parent. */
export function GlowRing({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={["pointer-events-none absolute inset-0", className]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="animate-pulse-ring absolute inset-[2%] rounded-full border-[10px] border-ember shadow-[0_0_60px_10px_rgba(255,106,61,0.55),inset_0_0_60px_10px_rgba(255,106,61,0.45)]" />
      <div className="absolute inset-[8%] rounded-full border border-[#ff9b6b]/60" />
      <div className="absolute inset-[14%] rounded-full bg-[radial-gradient(circle,#2a0d5e_0%,#1a0b3d_70%)] opacity-90" />
    </div>
  );
}
