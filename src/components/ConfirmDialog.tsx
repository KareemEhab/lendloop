"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";

// A native modal dialog: it traps focus, closes on Escape and puts focus back
// where it was. Render it only while it should be open.
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busyLabel = "Deleting…",
  cancelLabel = "Keep it",
  onConfirm,
  onClose,
  focusAfter,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  cancelLabel?: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  // Where focus goes after a confirmed action, for when the button that opened
  // the dialog no longer exists (its item was deleted or changed).
  focusAfter?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
      return;
    }
    // Closing first frees the page from the modal, so focus can move to it.
    dialog.current?.close();
    onClose();
    focusAfter?.();
  }

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="confirm-title"
      onClose={onClose}
    >
      <h2 id="confirm-title" className="mb-2 text-xl font-bold">
        {title}
      </h2>
      <div className="mb-4">{children}</div>
      {error ? (
        <p role="alert" className="field-error mb-3">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => dialog.current?.close()}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={busy}
          onClick={confirm}
        >
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
