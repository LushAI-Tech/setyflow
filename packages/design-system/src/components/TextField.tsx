import { useId } from "react";
import type { ComponentProps, ReactNode } from "react";
import { fieldClasses, labelClasses, messageClasses } from "./fieldStyles";
import { RequiredMark } from "./RequiredMark";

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
        <label htmlFor={inputId} className={labelClasses}>
          {label}
          {inputProps.required && <RequiredMark />}
        </label>
        {labelAction}
      </div>
      <div className="relative">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={fieldClasses({ invalid: Boolean(error), extra: ["h-12", trailing ? "pr-12" : ""].join(" ") })}
          {...inputProps}
        />
        {trailing && (
          <div className="absolute inset-y-0 right-2 flex items-center">{trailing}</div>
        )}
      </div>
      {(error || hint) && (
        <p
          id={describedBy}
          className={messageClasses(Boolean(error))}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
