"use client";

import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Short line under the title. */
  description?: ReactNode;
  children: ReactNode;
  /** Buttons row, right-aligned. */
  footer?: ReactNode;
  size?: "md" | "lg";
};

/**
 * Modal built on the native `<dialog>`: focus trapping, Esc to close and the
 * top layer come from the browser. Clicking the backdrop closes it.
 */
export function Dialog({ open, onClose, title, description, children, footer, size = "md" }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={[
        "m-auto w-[calc(100%-2rem)] rounded-3xl border border-white/15 bg-plum/95 p-0 text-white shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm",
        size === "lg" ? "max-w-3xl" : "max-w-lg",
      ].join(" ")}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div>
              <h2 id={titleId} className="text-xl font-medium tracking-tight">
                {title}
              </h2>
              {description && <p className="mt-1 text-sm text-white/60">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 grid size-9 shrink-0 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-6 pb-6">{children}</div>
          {footer && (
            <footer className="flex flex-wrap justify-end gap-3 border-t border-white/10 px-6 py-4">{footer}</footer>
          )}
        </div>
      )}
    </dialog>
  );
}
