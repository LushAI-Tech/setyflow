import { useId } from "react";
import type { ComponentProps, ReactNode } from "react";
import { fieldClasses, labelClasses, messageClasses } from "./fieldStyles";

export type SelectProps = {
  /** Omit for a bare select (then pass `aria-label`). */
  label?: string;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
} & Omit<ComponentProps<"select">, "className">;

/** Native select styled like `TextField`; options are its children. */
export function Select({ label, hint, error, className, id, children, ...props }: SelectProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error || hint ? `${inputId}-desc` : undefined;
  return (
    <div className={["flex flex-col gap-2", className].filter(Boolean).join(" ")}>
      {label && (
        <label htmlFor={inputId} className={labelClasses}>
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={fieldClasses({
            invalid: Boolean(error),
            extra: "h-12 cursor-pointer appearance-none pr-10 [&>option]:bg-plum [&>option]:text-white",
          })}
          {...props}
        >
          {children}
        </select>
        <svg
          aria-hidden
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-white/60"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
      {(error || hint) && (
        <p id={describedBy} className={messageClasses(Boolean(error))}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
