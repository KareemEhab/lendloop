"use client";

import { api } from "@convex/_generated/api";
import type { Category } from "@convex/lib/domain";
import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { BoardToolActions } from "./BoardToolActions";
import { CardSkeletons } from "./Skeleton";
import { ToolCard } from "./ToolCard";
import { CATEGORY_LABELS } from "@/lib/labels";

const PAGE_SIZE = 12;

export function BoardView({ category }: { category?: Category }) {
  const { data: me } = useQuery(convexQuery(api.users.me, {}));
  const { results, status, loadMore } = usePaginatedQuery(
    api.tools.list,
    category ? { category } : {},
    { initialNumItems: PAGE_SIZE },
  );

  if (status === "LoadingFirstPage") {
    return <CardSkeletons />;
  }

  if (results.length === 0) {
    return (
      <p className="notice">
        {category
          ? `No ${CATEGORY_LABELS[category].toLowerCase()} are listed yet. `
          : "No tools are listed yet. "}
        <Link href="/listings" className="font-semibold underline">
          List one of yours
        </Link>
        .
      </p>
    );
  }

  return (
    <>
      <ul className="board grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {results.map((tool) => (
          <li key={tool._id} className="flex min-w-0">
            <ToolCard
              tool={tool}
              lender={
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Lent by {tool.owner.name}</span>
                  {tool.owner.isTrustedLender ? (
                    <span className="badge badge-trusted">
                      <span aria-hidden="true">&#10003;</span> Trusted lender
                    </span>
                  ) : null}
                </p>
              }
              actions={
                <BoardToolActions
                  toolId={tool._id}
                  toolName={tool.name}
                  isMine={tool.isMine}
                  isAdmin={me?.role === "admin"}
                />
              }
            />
          </li>
        ))}
      </ul>
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={status === "LoadingMore"}
            onClick={() => loadMore(PAGE_SIZE)}
          >
            {status === "LoadingMore" ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}
    </>
  );
}
