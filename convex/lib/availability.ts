import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { isOverdue, rangesOverlap } from "./loanRules";

// BR-4: a tool is on loan when it has an approved loan that has started.
// An overdue loan stays approved until it is returned, so it still counts.
// This is the one place that decides it.
export async function isOnLoan(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  today: string,
): Promise<boolean> {
  const approved = ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    );
  for await (const loan of approved) {
    if (loan.startDate <= today) return true;
  }
  return false;
}

// Why a new approval or request must wait, or null when the dates are free.
// BR-5: an approved loan that is overdue blocks everything, because the tool
// is still out. Otherwise only an approved loan on the same days blocks.
export async function findBlock(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  dates: { startDate: string; endDate: string },
  today: string,
): Promise<"overdue" | "overlap" | null> {
  const approved = ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    );
  let overlaps = false;
  for await (const loan of approved) {
    if (isOverdue(loan, today)) return "overdue";
    if (rangesOverlap(loan, dates)) overlaps = true;
  }
  return overlaps ? "overlap" : null;
}
