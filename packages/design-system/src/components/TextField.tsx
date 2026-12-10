import { useId } from "react";
import type { ComponentProps, ReactNode } from "react";

export type TextFieldProps = {
  label: string;
  /** Shown under the input; replaced by `error` when present. */
  hint?: ReactNode;
  /** Replaces `hint` and marks the input invalid. May contain links, e.g. "Log in instead". */
  error?: ReactNode;
  /** Element rendered on the right of the label row, e.g. a "Forgot?" link. */
  labelAction?: ReactNode;
  /** Element rendered inside the input on the right, e.g. a show/hide toggle. */
  trailing?: ReactNode;
  className?: string;
} & Omit<ComponentProps<"input">, "className">;

export function TextField({
  label,
  hint,
  error,
  labelAction,
  trailing,
  className,
  id,
  ...inputProps
}: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error || hint ? `${inputId}-desc` : undefined;

  return (
    <div className={["flex flex-col gap-2", className].filter(Boolean).join(" ")}>
      <div className="flex items-center justify-between">
        <label htmlFor={inputId} className="text-sm font-medium text-white/90">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="relative">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            "h-12 w-full rounded-2xl border bg-white/10 px-4 text-base text-white placeholder:text-white/40 backdrop-blur-md transition outline-none",
            "focus:border-white/70 focus:bg-white/15 focus:ring-4 focus:ring-white/10",
            error ? "border-ember" : "border-white/20 hover:border-white/40",
            trailing ? "pr-12" : "",
          ].join(" ")}
          {...inputProps}
        />
        {trailing && (
          <div className="absolute inset-y-0 right-2 flex items-center">{trailing}</div>
        )}
      </div>
      {(error || hint) && (
        <p
          id={describedBy}
          className={["text-sm", error ? "text-[#ffb39a]" : "text-white/60"].join(" ")}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
