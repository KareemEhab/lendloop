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

export function MyRequestsView() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.loans.listMyRequests,
    {},
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">My requests</h1>
      <PagedList
        status={status}
        count={results.length}
        loadMore={loadMore}
        empty={
          <p>
            You haven&rsquo;t asked to borrow anything yet.{" "}
            <Link href="/board" className="font-semibold underline">
              Find a tool on the board
            </Link>
            .
          </p>
        }
      >
        {results.map((loan) => (
          <li key={loan._id}>
            <RequestRow loan={loan} />
          </li>
        ))}
      </PagedList>
    </>
  );
}

function RequestRow({
  loan,
}: {
  loan: LoanRowData & { _id: Id<"loans">; otherName: string };
}) {
  const announce = useAnnounce();
  const { mutateAsync: cancel, isPending } = useMutation({
    mutationFn: useConvexMutation(api.loans.cancel),
  });
  const [cancelling, setCancelling] = useState(false);
  const row = useRef<HTMLElement>(null);

  return (
    <>
      <LoanRow
        articleRef={row}
        loan={loan}
        loanId={loan._id}
        people={<>Lent by {loan.otherName}</>}
        actions={
          loan.status === "pending" ? (
            <button
              type="button"
              className="btn btn-quiet"
              disabled={isPending}
              onClick={() => setCancelling(true)}
            >
              Cancel<span className="sr-only"> request for {loan.toolName}</span>
            </button>
          ) : null
        }
      />
      {cancelling ? (
        <ConfirmDialog
          title={`Cancel your request for “${loan.toolName}”?`}
          confirmLabel="Cancel request"
          busyLabel="Cancelling…"
          cancelLabel="Keep request"
          onClose={() => setCancelling(false)}
          onConfirm={async () => {
            await cancel({ loanId: loan._id });
            announce(`Request for ${loan.toolName} cancelled`);
          }}
          focusAfter={() => row.current?.focus()}
        >
          <p>
            {loan.otherName} won&rsquo;t see it any more. You can ask again
            later.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
