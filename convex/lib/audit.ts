import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AuditAction, AuditDetail } from "./domain";

// The only way rows reach the audit log. Call it in the same mutation as the
// action it records, so one cannot be saved without the other. It is a plain
// helper, not a Convex function, so no client can call it, and nothing here
// updates or deletes a row.
export async function writeAudit(
  ctx: MutationCtx,
  entry: {
    actorId: Id<"users"> | null;
    action: AuditAction;
    targetId: string;
    detail?: AuditDetail;
  },
): Promise<void> {
  await ctx.db.insert("auditLog", { ...entry, at: Date.now() });
}
