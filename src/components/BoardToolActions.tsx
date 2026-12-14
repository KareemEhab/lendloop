"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useConvexMutation } from "@convex-dev/react-query";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { useAnnounce } from "./Announcer";
import { ConfirmDialog } from "./ConfirmDialog";
import { RequestForm } from "./RequestForm";

// What a person can do with one card on the board. Hiding a button is only
// politeness: the Convex functions refuse everyone else anyway.
export function BoardToolActions({
  toolId,
  toolName,
  isMine,
  isAdmin,
}: {
  toolId: Id<"tools">;
  toolName: string;
  isMine: boolean;
  isAdmin: boolean;
}) {
  const announce = useAnnounce();
  const { mutateAsync: requestLoan } = useMutation({
    mutationFn: useConvexMutation(api.loans.request),
  });
  const { mutateAsync: removeListing } = useMutation({
    mutationFn: useConvexMutation(api.admin.removeListing),
  });
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  const [removing, setRemoving] = useState(false);
  const sentNote = useRef<HTMLParagraphElement>(null);
  const requestButton = useRef<HTMLButtonElement>(null);

  return (
    <>
      {isMine ? (
        <span className="text-sm font-semibold text-soft">Your listing</span>
      ) : sent ? (
        <p ref={sentNote} tabIndex={-1} className="text-sm font-semibold">
          Request sent.{" "}
          <Link href="/requests" className="underline">
            See my requests
          </Link>
        </p>
      ) : asking ? null : (
        <button
          ref={requestButton}
          type="button"
          className="btn btn-primary"
          onClick={() => setAsking(true)}
        >
          Request<span className="sr-only"> {toolName}</span>
        </button>
      )}

      {isAdmin ? (
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => setRemoving(true)}
        >
          Remove listing<span className="sr-only"> {toolName}</span>
        </button>
      ) : null}

      {asking && !isMine ? (
        <div className="w-full">
          <RequestForm
            toolName={toolName}
            onCancel={() => {
              setAsking(false);
              requestAnimationFrame(() => requestButton.current?.focus());
            }}
            onSubmit={async (dates) => {
              await requestLoan({ toolId, ...dates });
              setAsking(false);
              setSent(true);
              announce(`Request sent for ${toolName}`);
              // The form (and the focus in it) is gone, so move to the result.
              requestAnimationFrame(() => sentNote.current?.focus());
            }}
          />
        </div>
      ) : null}

      {removing ? (
        <ConfirmDialog
          title={`Remove “${toolName}” from the board?`}
          confirmLabel="Remove listing"
          busyLabel="Removing…"
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await removeListing({ toolId });
            announce(`${toolName} removed`);
          }}
          focusAfter={() => document.getElementById("board-heading")?.focus()}
        >
          <p>
            It disappears for everyone and requests waiting on it are
            cancelled. A loan that is already approved stays on record, and its
            owner can still mark it as returned.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
