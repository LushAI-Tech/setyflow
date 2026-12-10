import type { ComponentProps, ReactNode } from "react";

export type IconButtonProps = {
  /** Accessible name; also shown as the tooltip. */
  label: string;
  children: ReactNode;
  size?: "sm" | "md";
  tone?: "default" | "danger";
} & Omit<ComponentProps<"button">, "children" | "aria-label">;

/** Round icon-only button. */
export function IconButton({
  label,
  children,
  size = "md",
  tone = "default",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={[
        "grid shrink-0 place-items-center rounded-full text-white/70 transition focus-visible:outline-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-40",
        tone === "danger" ? "hover:bg-ember/20 hover:text-[#ffb39a]" : "hover:bg-white/10 hover:text-white",
        size === "sm" ? "size-8" : "size-10",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
