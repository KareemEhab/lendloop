"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { DeliveryErrorCode, DeliveryKind, DeliveryType } from "@convex/lib/domain";
import { useConvexMutation } from "@convex-dev/react-query";
import { useMutation } from "@tanstack/react-query";
import { usePaginatedQuery } from "convex/react";
import { useId, useRef, useState } from "react";
import { useAnnounce } from "./Announcer";
import { PagedList, ROW_PAGE_SIZE } from "./PagedList";
import { errorMessage } from "@/lib/errors";
import { deliveryTypeLabel, errorCodeLabel, formatInstant } from "@/lib/labels";

// The Automation tab (spec 005): messages that did not go out, and workflow
// runs that stopped. Nothing here shows an email address or a person's name.
export function AdminAutomation() {
  return (
    <div className="grid gap-10">
      <FailedDeliveries />
      <WorkflowFailures />
    </div>
  );
}

function FailedDeliveries() {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { results, status, loadMore } = usePaginatedQuery(
    api.admin.listFailedDeliveries,
    {},
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="mb-1 text-xl font-bold">
        Messages that failed
      </h2>
      <p className="mb-4 text-soft">
        These emails did not go out. Retry sends one again. An overdue reminder is tried again
        by the next daily run, so it has no Retry button.
      </p>
      <PagedList
        status={status}
        count={results.length}
        loadMore={loadMore}
        empty={<p>Nothing has failed. Every message went out.</p>}
      >
        {results.map((delivery) => (
          <li key={delivery._id}>
            <FailedRow delivery={delivery} focusHeading={() => heading.current?.focus()} />
          </li>
        ))}
      </PagedList>
    </section>
  );
}

function FailedRow({
  delivery,
  focusHeading,
}: {
  delivery: {
    _id: Id<"deliveries">;
    kind: DeliveryKind;
    type: DeliveryType;
    toolName: string;
    errorCode?: DeliveryErrorCode;
    attempts: number;
    updatedAt: number;
  };
  focusHeading: () => void;
}) {
  const announce = useAnnounce();
  const { mutateAsync, isPending } = useMutation({
    mutationFn: useConvexMutation(api.admin.retryDelivery),
  });
  const [error, setError] = useState("");
  const label = `${deliveryTypeLabel(delivery.type)} for ${delivery.toolName}`;

  async function retry() {
    setError("");
    try {
      await mutateAsync({ deliveryId: delivery._id });
      announce(`${label} is queued to send again`);
      // The row leaves this list once it is queued, taking the focus with it.
      focusHeading();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="break-words text-lg font-bold">{label}</h3>
          <p>Failed: {errorCodeLabel(delivery.errorCode)}</p>
          <p className="text-sm text-soft">
            {delivery.attempts === 1 ? "1 attempt" : `${delivery.attempts} attempts`}, last{" "}
            {formatInstant(delivery.updatedAt)}
          </p>
        </div>
        {delivery.kind === "notification" ? (
          <button type="button" className="btn btn-primary" disabled={isPending} onClick={retry}>
            {isPending ? "Retrying…" : "Retry"}
            <span className="sr-only"> {label}</span>
          </button>
        ) : (
          <p className="text-sm text-soft">Sent again by the next daily run</p>
        )}
      </div>
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function WorkflowFailures() {
  const id = useId();
  const { results, status, loadMore } = usePaginatedQuery(
    api.admin.listWorkflowFailures,
    {},
    { initialNumItems: ROW_PAGE_SIZE },
  );

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="mb-1 text-xl font-bold">
        Workflow failures
      </h2>
      <p className="mb-4 text-soft">
        Runs the n8n error workflow reported, newest first. Open the execution number in n8n for
        the details.
      </p>
      <PagedList
        status={status}
        count={results.length}
        loadMore={loadMore}
        empty={<p>No workflow has reported a failure.</p>}
      >
        {results.map((failure) => (
          <li key={failure._id} className="row">
            <h3 className="break-words text-lg font-bold">{failure.workflow}</h3>
            <p>
              {errorCodeLabel(failure.errorCode)} Execution {failure.executionId}.
            </p>
            <p className="text-sm text-soft">{formatInstant(failure.createdAt)}</p>
          </li>
        ))}
      </PagedList>
    </section>
  );
}
