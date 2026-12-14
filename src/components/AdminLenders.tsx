"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useConvexMutation } from "@convex-dev/react-query";
import { useMutation } from "@tanstack/react-query";
import { usePaginatedQuery } from "convex/react";
import { useState } from "react";
import { useAnnounce } from "./Announcer";
import { PagedList, ROW_PAGE_SIZE } from "./PagedList";
import { errorMessage } from "@/lib/errors";

export function AdminLenders() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.admin.listLenders,
    {},
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <section aria-labelledby="lenders-title">
      <h2 id="lenders-title" className="mb-1 text-xl font-bold">
        Lenders
      </h2>
      <p className="mb-4 text-soft">
        A trusted lender gets a badge on every tool they list.
      </p>
      <PagedList
        status={status}
        count={results.length}
        loadMore={loadMore}
        empty={<p>Nobody has signed in yet.</p>}
      >
        {results.map((person) => (
          <li key={person._id}>
            <LenderRow person={person} />
          </li>
        ))}
      </PagedList>
    </section>
  );
}

function LenderRow({
  person,
}: {
  person: { _id: Id<"users">; name: string; isTrustedLender: boolean };
}) {
  const announce = useAnnounce();
  const { mutateAsync, isPending } = useMutation({
    mutationFn: useConvexMutation(api.admin.setTrustedLender),
  });
  const [error, setError] = useState("");

  async function change(isTrusted: boolean) {
    setError("");
    try {
      await mutateAsync({ userId: person._id, isTrusted });
      announce(
        isTrusted
          ? `${person.name} is now a trusted lender`
          : `${person.name} is no longer a trusted lender`,
      );
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="break-words text-lg font-bold">{person.name}</h3>
          <p className="text-sm text-soft">
            {person.isTrustedLender ? "Trusted lender" : "Not a trusted lender"}
          </p>
        </div>
        <button
          type="button"
          className={`btn ${person.isTrustedLender ? "btn-quiet" : "btn-primary"}`}
          disabled={isPending}
          onClick={() => change(!person.isTrustedLender)}
        >
          {person.isTrustedLender ? "Remove trust" : "Mark as trusted"}
          <span className="sr-only"> for {person.name}</span>
        </button>
      </div>
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
