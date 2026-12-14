"use client";

import { api } from "@convex/_generated/api";
import { usePaginatedQuery } from "convex/react";
import { PagedList, ROW_PAGE_SIZE } from "./PagedList";
import { describeAudit, formatInstant } from "@/lib/labels";

// The audit log (spec 008): who did what, and when. Read only.
export function AdminHistory() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.admin.listAudit,
    {},
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <section aria-labelledby="history-title">
      <h2 id="history-title" className="mb-1 text-xl font-bold">
        History
      </h2>
      <p className="mb-4 text-soft">
        Admin actions, newest first. Nobody can edit this list.
      </p>
      <PagedList
        status={status}
        count={results.length}
        loadMore={loadMore}
        empty={<p>Nothing has been recorded yet.</p>}
      >
        {results.map((row) => (
          <li key={row._id} className="row">
            <p>{describeAudit(row)}</p>
            <p className="text-sm text-soft">{formatInstant(row.at)}</p>
          </li>
        ))}
      </PagedList>
    </section>
  );
}
