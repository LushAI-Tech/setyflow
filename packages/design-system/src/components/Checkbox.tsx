import type { ComponentProps, ReactNode } from "react";

export type CheckboxProps = {
  label: ReactNode;
  className?: string;
} & Omit<ComponentProps<"input">, "type" | "className">;

export function Checkbox({ label, className, ...inputProps }: CheckboxProps) {
  return (
    <label
      className={[
        "inline-flex cursor-pointer items-center gap-2.5 text-sm text-white/85 select-none",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        {...inputProps}
      />
      <span
        aria-hidden
        className="grid h-5 w-5 place-items-center rounded-md border border-white/40 bg-white/10 transition peer-checked:border-white peer-checked:bg-white peer-focus-visible:ring-4 peer-focus-visible:ring-white/20 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="text-ink">
          <path
            d="M2.5 6.2 5 8.5l4.5-5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {label}
    </label>
  );
}
