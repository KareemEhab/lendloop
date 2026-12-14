import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { writeAudit } from "./lib/audit";
import { todayUtc } from "./lib/dates";
import {
  auditActionValidator,
  auditDetailValidator,
  loanStatusValidator,
} from "./lib/domain";
import { fail } from "./lib/errors";
import { isOverdue } from "./lib/loanRules";
import { enforceLimit } from "./lib/rateLimits";
import { cancelPendingAndDelete } from "./lib/removeTool";

// Names only: no admin screen needs an email.
async function nameOf(ctx: QueryCtx, userId: Id<"users">): Promise<string> {
  return (await ctx.db.get(userId))?.name ?? "A neighbor";
}

// Unlike an owner, an admin may remove a tool that is on loan: the loan record
// stays, and its lender can still mark it returned.
export const removeListing = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    await enforceLimit(ctx, "adminAction", admin);
    const tool = await ctx.db.get(args.toolId);
    if (tool === null) fail("NOT_FOUND", "That tool does not exist.");
    await cancelPendingAndDelete(ctx, tool);
    await writeAudit(ctx, {
      actorId: admin._id,
      action: "listing.removed",
      targetId: tool._id,
    });
    return null;
  },
});

export const listLoans = query({
  args: {
    status: v.optional(loanStatusValidator),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("loans"),
      toolName: v.string(),
      toolRemoved: v.boolean(),
      lenderName: v.string(),
      borrowerName: v.string(),
      startDate: v.string(),
      endDate: v.string(),
      status: loanStatusValidator,
      isOverdue: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const today = todayUtc();
    const { status } = args;
    const loans = status
      ? ctx.db
          .query("loans")
          .withIndex("by_status_endDate", (q) => q.eq("status", status))
      : ctx.db.query("loans");
    const result = await loans.order("desc").paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (loan) => ({
        _id: loan._id,
        toolName: loan.toolName,
        toolRemoved: (await ctx.db.get(loan.toolId)) === null,
        lenderName: await nameOf(ctx, loan.lenderId),
        borrowerName: await nameOf(ctx, loan.borrowerId),
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        isOverdue: isOverdue(loan, today),
      })),
    );
    return { ...result, page };
  },
});

export const listLenders = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("users"),
      name: v.string(),
      isTrustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = await ctx.db.query("users").order("desc").paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((user) => ({
        _id: user._id,
        name: user.name,
        isTrustedLender: user.isTrustedLender,
      })),
    };
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), isTrusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    await enforceLimit(ctx, "adminAction", admin);
    const user = await ctx.db.get(args.userId);
    if (user === null) fail("NOT_FOUND", "That person does not exist.");
    // Setting what is already set changes nothing, so it logs nothing either.
    if (user.isTrustedLender === args.isTrusted) return null;
    await ctx.db.patch(user._id, { isTrustedLender: args.isTrusted });
    await writeAudit(ctx, {
      actorId: admin._id,
      action: "lender.trust_changed",
      targetId: user._id,
      detail: args.isTrusted ? "trusted" : "untrusted",
    });
    return null;
  },
});

// The History tab. `actorName` is null for the Convex CLI (shown as "Operator").
// `targetName` is filled only when the target is a person who still exists.
export const listAudit = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("auditLog"),
      action: auditActionValidator,
      detail: v.optional(auditDetailValidator),
      at: v.number(),
      actorName: v.union(v.string(), v.null()),
      targetName: v.union(v.string(), v.null()),
      targetId: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = await ctx.db
      .query("auditLog")
      .withIndex("by_at")
      .order("desc")
      .paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (row) => {
        const targetUserId = ctx.db.normalizeId("users", row.targetId);
        return {
          _id: row._id,
          action: row.action,
          detail: row.detail,
          at: row.at,
          actorName: row.actorId === null ? null : await nameOf(ctx, row.actorId),
          targetName: targetUserId === null ? null : await nameOf(ctx, targetUserId),
          targetId: row.targetId,
        };
      }),
    );
    return { ...result, page };
  },
});
