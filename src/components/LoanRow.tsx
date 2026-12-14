"use client";

import type { Id } from "@convex/_generated/dataModel";
import type { LoanStatus } from "@convex/lib/domain";
import type { ReactNode, Ref } from "react";
import { LoanActivity } from "./LoanActivity";
import { formatDateRange, loanStatusLabel } from "@/lib/labels";

export type LoanRowData = {
  toolName: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  isOverdue: boolean;
};

// One loan as a row: the tool, what state it is in (in words), the days, who
// is on the other side, and whatever actions the screen offers.
export function LoanRow({
  loan,
  loanId,
  people,
  note,
  actions,
  error,
  articleRef,
}: {
  loan: LoanRowData;
  // Given where the reader may see the loan's activity (the two people on it,
  // and admins).
  loanId?: Id<"loans">;
  people: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  error?: string;
  // Focus lands here after an action, when the button that was used has gone.
  articleRef?: Ref<HTMLElement>;
}) {
  return (
    <article ref={articleRef} tabIndex={-1} className="row">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="break-words text-lg font-bold">{loan.toolName}</h2>
        <span
          className={`badge badge-status ${loan.isOverdue ? "badge-overdue" : ""}`}
        >
          {loanStatusLabel(loan.status, loan.isOverdue)}
        </span>
      </div>
      <p>{formatDateRange(loan.startDate, loan.endDate)}</p>
      <p className="text-sm text-soft">{people}</p>
      {note ? <p className="text-sm">{note}</p> : null}
      {actions ? <div className="flex flex-wrap gap-2 pt-1">{actions}</div> : null}
      {loanId ? <LoanActivity loanId={loanId} /> : null}
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
    </article>
  );
}
