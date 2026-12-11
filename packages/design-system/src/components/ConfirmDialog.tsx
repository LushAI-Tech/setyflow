"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { TextField } from "./TextField";

export type ConfirmDialogProps = {
  open: boolean;
  title: ReactNode;
  /** What will happen, e.g. "This can't be undone." */
  description?: ReactNode;
  /** The confirm button's label, naming the action: "Delete song", not "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` (the default) for actions that destroy or remove something. */
  tone?: "danger" | "default";
  /**
   * For the most destructive actions: the confirm button stays disabled until
   * this exact text is typed (e.g. a band's name).
   */
  requireText?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Asks before doing something that's hard to undo. Cancel has focus first, so
 * Enter or Esc never destroys anything by accident; Esc and the backdrop cancel.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  requireText,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      footer={null}
    >
      {/* Dialog unmounts its content when closed, so typed text never carries over. */}
      <ConfirmBody
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        tone={tone}
        requireText={requireText}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    </Dialog>
  );
}

function ConfirmBody({
  confirmLabel,
  cancelLabel,
  tone,
  requireText,
  onConfirm,
  onCancel,
}: Pick<ConfirmDialogProps, "confirmLabel" | "cancelLabel" | "tone" | "requireText" | "onConfirm" | "onCancel">) {
  const [typed, setTyped] = useState("");
  const ready = requireText === undefined || typed.trim() === requireText;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (ready) onConfirm();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      {requireText !== undefined && (
        <TextField
          label={`Type “${requireText}” to confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onCancel} autoFocus={requireText === undefined}>
          {cancelLabel}
        </Button>
        <Button type="submit" variant={tone === "danger" ? "danger" : "primary"} disabled={!ready}>
          {confirmLabel}
        </Button>
      </div>
    </form>
  );
}
