"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useAnnounce } from "./Announcer";
import { ConfirmDialog } from "./ConfirmDialog";
import { CardSkeletons } from "./Skeleton";
import { ToolCard } from "./ToolCard";
import { ToolForm } from "./ToolForm";

export function ListingsView() {
  const { data: tools, isError } = useQuery(convexQuery(api.tools.listMine, {}));
  const { mutateAsync: createTool } = useMutation({
    mutationFn: useConvexMutation(api.tools.create),
  });
  const { mutateAsync: updateTool } = useMutation({
    mutationFn: useConvexMutation(api.tools.update),
  });
  const { mutateAsync: removeTool } = useMutation({
    mutationFn: useConvexMutation(api.tools.remove),
  });

  const announce = useAnnounce();
  const heading = useRef<HTMLHeadingElement>(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);
  const [deletingId, setDeletingId] = useState<Id<"tools"> | null>(null);
  const deleting = tools?.find((tool) => tool._id === deletingId);

  // After a form closes, focus goes back to the button that opened it, so a
  // keyboard user keeps their place. Done after render, once the button exists.
  const addButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<Id<"tools"> | "add" | null>(null);
  useEffect(() => {
    const pending = returnFocus.current;
    if (pending === null) return;
    returnFocus.current = null;
    const target =
      pending === "add"
        ? addButton.current
        : document.getElementById(`edit-${pending}`);
    target?.focus();
  });
  function closeAdd() {
    returnFocus.current = "add";
    setAdding(false);
  }
  function closeEdit(toolId: Id<"tools">) {
    returnFocus.current = toolId;
    setEditingId(null);
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold">
          My listings
        </h1>
        {!adding ? (
          <button
            ref={addButton}
            type="button"
            className="btn btn-primary"
            onClick={() => setAdding(true)}
          >
            Add a tool
          </button>
        ) : null}
      </div>

      {adding ? (
        <div className="mb-6">
          <ToolForm
            submitLabel="Add tool"
            onCancel={closeAdd}
            onSubmit={async (values) => {
              await createTool(values);
              closeAdd();
              announce("Tool added");
            }}
          />
        </div>
      ) : null}

      {isError ? (
        <p role="alert" className="notice">
          We couldn&rsquo;t load your listings. Reload the page to try again.
        </p>
      ) : tools === undefined ? (
        <CardSkeletons />
      ) : tools.length === 0 ? (
        <p className="notice">
          You haven&rsquo;t listed anything yet. Add a tool so neighbors can
          borrow it.
        </p>
      ) : (
        <ul className="board grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool._id} className="flex min-w-0">
              {editingId === tool._id ? (
                <ToolForm
                  initial={tool}
                  submitLabel="Save changes"
                  onCancel={() => closeEdit(tool._id)}
                  onSubmit={async (values) => {
                    await updateTool({ toolId: tool._id, ...values });
                    closeEdit(tool._id);
                    announce("Changes saved");
                  }}
                />
              ) : (
                <ToolCard
                  tool={tool}
                  actions={
                    <>
                      <button
                        id={`edit-${tool._id}`}
                        type="button"
                        className="btn btn-quiet"
                        onClick={() => setEditingId(tool._id)}
                      >
                        Edit<span className="sr-only"> {tool.name}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => setDeletingId(tool._id)}
                      >
                        Delete<span className="sr-only"> {tool.name}</span>
                      </button>
                    </>
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {deleting ? (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          confirmLabel="Delete tool"
          onClose={() => setDeletingId(null)}
          onConfirm={async () => {
            await removeTool({ toolId: deleting._id });
            announce("Tool deleted");
          }}
          // The card that opened this dialog is gone, so focus goes to the heading.
          focusAfter={() => heading.current?.focus()}
        >
          <p>
            Neighbors will no longer see it, and any requests waiting on it are
            cancelled. This can&rsquo;t be undone.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
