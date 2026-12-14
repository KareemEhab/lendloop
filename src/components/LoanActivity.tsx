"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { activityLabel, formatInstant, formatRelative } from "@/lib/labels";
import { useNow } from "@/lib/useNow";

// "Activity" under a loan (US-21). Closed by default: a list of loans would
// otherwise subscribe to one extra query per row. Nothing is fetched until a
// person opens it, and the result stays cached for the usual five minutes, so
// closing and opening again is instant.
export function LoanActivity({ loanId }: { loanId: Id<"loans"> }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="activity"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Activity<span className="sr-only"> for this request</span>
      </summary>
      {open ? <ActivityList loanId={loanId} /> : null}
    </details>
  );
}

function ActivityList({ loanId }: { loanId: Id<"loans"> }) {
  const { data, isError } = useQuery(convexQuery(api.loans.activity, { loanId }));
  const now = useNow();

  if (isError) {
    return (
      <p role="alert" className="field-error">
        Activity could not be loaded. Try again in a moment.
      </p>
    );
  }
  if (data === undefined) {
    return (
      <p aria-busy="true" className="text-sm text-soft">
        Loading activity&hellip;
      </p>
    );
  }
  if (data.length === 0) {
    return <p className="text-sm text-soft">Nothing has been sent for this request yet.</p>;
  }
  return (
    <ul className="grid gap-1 text-sm">
      {data.map((item) => (
        <li key={`${item.type}-${item.status}-${item.at}`}>
          {activityLabel(item.type, item.status)}{" "}
          <time dateTime={new Date(item.at).toISOString()} title={formatInstant(item.at)}>
            {now === null ? formatInstant(item.at) : formatRelative(item.at, now)}
            {now === null ? null : (
              <span className="sr-only">, {formatInstant(item.at)}</span>
            )}
          </time>
        </li>
      ))}
    </ul>
  );
}
