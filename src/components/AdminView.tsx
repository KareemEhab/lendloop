"use client";

import { api } from "@convex/_generated/api";
import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { AdminAutomation } from "./AdminAutomation";
import { AdminHistory } from "./AdminHistory";
import { AdminLenders } from "./AdminLenders";
import { AdminLoans } from "./AdminLoans";
import { RowSkeletons } from "./Skeleton";

export const ADMIN_TABS = [
  { id: "loans", label: "Loans" },
  { id: "lenders", label: "Lenders" },
  { id: "automation", label: "Automation" },
  { id: "history", label: "History" },
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number]["id"];

// The tab is in the URL, so each one can be bookmarked, and only the open one
// loads its data. Convex refuses every admin function to anyone else; this
// only decides what to draw.
export function AdminView({ tab }: { tab: AdminTab }) {
  const { data: me } = useQuery(convexQuery(api.users.me, {}));

  if (me === undefined) return <RowSkeletons count={2} />;
  if (me === null || me.role !== "admin") return <NotAvailable />;

  return (
    <>
      <h1 className="mb-4 text-3xl font-bold">Admin</h1>
      <nav aria-label="Admin sections" className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {ADMIN_TABS.map(({ id, label }) => (
            <li key={id}>
              <Link
                href={`/admin?tab=${id}`}
                aria-current={tab === id ? "page" : undefined}
                className={`btn ${tab === id ? "btn-primary" : "btn-quiet font-normal"}`}
              >
                {tab === id ? <span aria-hidden="true">&#10003;</span> : null}
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {tab === "loans" ? <AdminLoans /> : null}
      {tab === "lenders" ? <AdminLenders /> : null}
      {tab === "automation" ? <AdminAutomation /> : null}
      {tab === "history" ? <AdminHistory /> : null}
    </>
  );
}

// Says nothing about whether the page exists for someone else.
function NotAvailable() {
  return (
    <div className="notice">
      <h1 className="mb-2 text-2xl font-bold">This page isn&rsquo;t available</h1>
      <p className="mb-4">Only admins can open it.</p>
      <Link href="/board" className="btn btn-quiet">
        Back to the board
      </Link>
    </div>
  );
}
