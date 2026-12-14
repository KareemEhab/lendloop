"use client";

import { api } from "@convex/_generated/api";
import { LOAN_STATUSES, type LoanStatus } from "@convex/lib/domain";
import { usePaginatedQuery } from "convex/react";
import { useId, useState } from "react";
import { LoanRow } from "./LoanRow";
import { PagedList, ROW_PAGE_SIZE } from "./PagedList";
import { loanStatusLabel } from "@/lib/labels";

export function AdminLoans() {
  const id = useId();
  const [status, setStatus] = useState<LoanStatus | "all">("all");
  const { results, status: paging, loadMore } = usePaginatedQuery(
    api.admin.listLoans,
    status === "all" ? {} : { status },
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="mb-3 text-xl font-bold">
        All loans
      </h2>
      <div className="mb-4 max-w-xs">
        <label htmlFor={`${id}-status`} className="field-label">
          Show
        </label>
        <select
          id={`${id}-status`}
          className="field"
          value={status}
          onChange={(event) => {
            const chosen = event.target.value;
            setStatus(LOAN_STATUSES.find((s) => s === chosen) ?? "all");
          }}
        >
          <option value="all">All loans</option>
          {LOAN_STATUSES.map((s) => (
            <option key={s} value={s}>
              {loanStatusLabel(s, false)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <PagedList
          status={paging}
          count={results.length}
          loadMore={loadMore}
          empty={<p>No loans match.</p>}
        >
          {results.map((loan) => (
            <li key={loan._id}>
              <LoanRow
                loan={loan}
                loanId={loan._id}
                people={
                  <>
                    Lent by {loan.lenderName} to {loan.borrowerName}
                  </>
                }
                note={loan.toolRemoved ? "The listing has been removed." : undefined}
              />
            </li>
          ))}
        </PagedList>
      </div>
    </section>
  );
}
