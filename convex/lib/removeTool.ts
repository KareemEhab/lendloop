import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

// Cancels every pending request on the tool, then deletes it. Loans that were
// approved or finished keep their own copy of the tool name.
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
    await ctx.db.patch(loan._id, { status: "cancelled" });
  }
  await ctx.db.delete(tool._id);
}
