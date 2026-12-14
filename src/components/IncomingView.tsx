"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useConvexMutation } from "@convex-dev/react-query";
import { useMutation } from "@tanstack/react-query";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useAnnounce } from "./Announcer";
import { ConfirmDialog } from "./ConfirmDialog";
import { LoanRow, type LoanRowData } from "./LoanRow";
import { PagedList, ROW_PAGE_SIZE } from "./PagedList";
import { errorMessage } from "@/lib/errors";
import { formatDay } from "@/lib/labels";

export function IncomingView() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.loans.listIncoming,
    {},
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Incoming requests</h1>
      <PagedList
        status={status}
        count={results.length}
        loadMore={loadMore}
        empty={
          <p>
            Nobody has asked to borrow your tools yet.{" "}
            <Link href="/listings" className="font-semibold underline">
              See your listings
            </Link>
            .
          </p>
        }
      >
        {results.map((loan) => (
          <li key={loan._id}>
            <IncomingRow loan={loan} />
          </li>
        ))}
      </PagedList>
    </>
  );
}

function IncomingRow({
  loan,
}: {
  loan: LoanRowData & { _id: Id<"loans">; otherName: string };
}) {
  const announce = useAnnounce();
  const approve = useMutation({ mutationFn: useConvexMutation(api.loans.approve) });
  const decline = useMutation({ mutationFn: useConvexMutation(api.loans.decline) });
  const markReturned = useMutation({
    mutationFn: useConvexMutation(api.loans.markReturned),
  });
  const [declining, setDeclining] = useState(false);
  const [error, setError] = useState("");
  const row = useRef<HTMLElement>(null);
  const busy = approve.isPending || decline.isPending || markReturned.isPending;
  const who = loan.otherName;
  // The server checks this too; here it only avoids offering a button that
  // would be refused. Calendar days are UTC.
  const startsLater = loan.startDate > new Date().toISOString().slice(0, 10);

  // Approve and return: the result shows beside the buttons that were used.
  async function run(
    action: typeof approve | typeof markReturned,
    message: string,
  ) {
    setError("");
    try {
      await action.mutateAsync({ loanId: loan._id });
      announce(message);
      // The buttons just disappeared, so focus moves to the row.
      requestAnimationFrame(() => row.current?.focus());
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <>
      <LoanRow
        articleRef={row}
        loan={loan}
        loanId={loan._id}
        people={<>Requested by {who}</>}
        error={error}
        note={
          loan.status === "approved" && startsLater
            ? `Starts on ${formatDay(loan.startDate)}. You can mark it returned once it has started.`
            : undefined
        }
        actions={
          loan.status === "pending" ? (
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => run(approve, `Request from ${who} approved`)}
              >
                Approve
                <span className="sr-only">
                  {" "}
                  request from {who} for {loan.toolName}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-quiet"
                disabled={busy}
                onClick={() => setDeclining(true)}
              >
                Decline
                <span className="sr-only">
                  {" "}
                  request from {who} for {loan.toolName}
                </span>
              </button>
            </>
          ) : loan.status === "approved" && !startsLater ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run(markReturned, `${loan.toolName} marked as returned`)}
            >
              Mark as returned
              <span className="sr-only">
                {" "}
                for {loan.toolName} borrowed by {who}
              </span>
            </button>
          ) : null
        }
      />
      {declining ? (
        <ConfirmDialog
          title={`Decline the request from ${who} for “${loan.toolName}”?`}
          confirmLabel="Decline request"
          busyLabel="Declining…"
          cancelLabel="Go back"
          onClose={() => setDeclining(false)}
          onConfirm={async () => {
            await decline.mutateAsync({ loanId: loan._id });
            announce(`Request from ${who} declined`);
          }}
          focusAfter={() => row.current?.focus()}
        >
          <p>The request is closed. {who} can ask again.</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
