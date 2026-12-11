import { useId } from "react";
import type { ComponentProps, ReactNode } from "react";
import { fieldClasses, labelClasses, messageClasses } from "./fieldStyles";
import { RequiredMark } from "./RequiredMark";

export type TextAreaProps = {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Monospace text, e.g. for chord charts. */
  mono?: boolean;
  className?: string;
} & Omit<ComponentProps<"textarea">, "className">;

export function TextArea({ label, hint, error, mono, className, id, rows = 4, ...props }: TextAreaProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error || hint ? `${inputId}-desc` : undefined;
  return (
    <div className={["flex flex-col gap-2", className].filter(Boolean).join(" ")}>
      <label htmlFor={inputId} className={labelClasses}>
        {label}
        {props.required && <RequiredMark />}
      </label>
      <textarea
        id={inputId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={fieldClasses({
          invalid: Boolean(error),
          extra: ["py-3 leading-relaxed", mono ? "font-mono text-sm" : ""].join(" "),
        })}
        {...props}
      />
      {(error || hint) && (
        <p id={describedBy} className={messageClasses(Boolean(error))}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
