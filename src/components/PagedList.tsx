"use client";

import type { PaginationStatus } from "convex/react";
import type { ReactNode } from "react";
import { RowSkeletons } from "./Skeleton";

export const ROW_PAGE_SIZE = 15;

// The states every paginated list shares: loading, empty, and "Load more".
export function PagedList({
  status,
  count,
  loadMore,
  empty,
  children,
}: {
  status: PaginationStatus;
  count: number;
  loadMore: (numItems: number) => void;
  empty: ReactNode;
  children: ReactNode;
}) {
  if (status === "LoadingFirstPage") return <RowSkeletons />;
  if (count === 0) return <div className="notice">{empty}</div>;
  return (
    <>
      <ul className="grid gap-3">{children}</ul>
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={status === "LoadingMore"}
            onClick={() => loadMore(ROW_PAGE_SIZE)}
          >
            {status === "LoadingMore" ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}
    </>
  );
}
