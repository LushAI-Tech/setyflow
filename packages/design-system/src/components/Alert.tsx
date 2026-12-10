import type { ReactNode } from "react";

export type AlertTone = "error" | "info";

const tones: Record<AlertTone, string> = {
  error: "border-ember/60 bg-ember/15 text-[#ffd2c2]",
  info: "border-white/25 bg-white/10 text-white/90",
};

/** Inline message for a form or section, e.g. "Invalid email or password". */
export function Alert({
  tone = "error",
  children,
  className,
}: {
  tone?: AlertTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={[
        "flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm backdrop-blur-md",
        tones[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden
        className="mt-px shrink-0"
      >
        <circle cx="12" cy="12" r="9" />
        <path d={tone === "error" ? "M12 7.5v5.5M12 16.5h.01" : "M12 11v5.5M12 7.5h.01"} />
      </svg>
      <div>{children}</div>
    </div>
  );
}
