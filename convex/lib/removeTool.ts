import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { transitionLoan } from "./loanTransitions";

// Cancels every pending request on the tool, then deletes it. Loans that were
// approved or finished keep their own copy of the tool name. The same helper
// serves owners and admins: who may remove, and whether an approved loan blocks
// it, is decided by the caller.
export async function cancelPendingAndDelete(
  ctx: MutationCtx,
  tool: Doc<"tools">,
): Promise<void> {
  const pending = ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", tool._id).eq("status", "pending"),
    );
  for await (const loan of pending) {
    await transitionLoan(ctx, loan, "cancelled", { listingRemoved: true });
  }
  await ctx.db.delete(tool._id);
}
