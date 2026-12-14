import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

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
