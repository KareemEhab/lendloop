import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { findBlock } from "./lib/availability";
import { todayUtc } from "./lib/dates";
import { deliveryTypeValidator, loanStatusValidator } from "./lib/domain";
import { fail } from "./lib/errors";
import { checkLoanDates, isOverdue } from "./lib/loanRules";
import { assertCanTransition, createLoan, transitionLoan } from "./lib/loanTransitions";
import { enforceLimit } from "./lib/rateLimits";

const loanRowValidator = v.object({
  _id: v.id("loans"),
  _creationTime: v.number(),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  status: loanStatusValidator,
  isOverdue: v.boolean(),
  // The other person on the loan: a name only, never an email.
  otherName: v.string(),
});

type Party = "lender" | "borrower";

// Loads a loan for a change. Only the named party may touch it: the loan's own
// lender and borrower, so an admin who is not a party is refused too. The lender
// comes from the loan, not the tool, because the tool may be gone.
async function loadLoanFor(
  ctx: QueryCtx,
  loanId: Id<"loans">,
  user: Doc<"users">,
  party: Party,
): Promise<Doc<"loans">> {
  const loan = await ctx.db.get(loanId);
  if (loan === null) fail("NOT_FOUND", "That request does not exist.");
  const allowed = party === "lender" ? loan.lenderId : loan.borrowerId;
  if (allowed !== user._id) {
    fail(
      "FORBIDDEN",
      party === "lender"
        ? "Only the tool's owner can do this."
        : "Only the person who asked can do this.",
    );
  }
  return loan;
}

// Shared by request and approve: the dates must not clash with a loan that is
// already approved, or with one that is overdue and still out.
async function assertDatesFree(
  ctx: QueryCtx,
  loan: { toolId: Id<"tools">; startDate: string; endDate: string },
  today: string,
): Promise<void> {
  const block = await findBlock(ctx, loan.toolId, loan, today);
  if (block === "overdue") {
    fail("CONFLICT", "This tool is overdue and hasn't been returned yet.");
  }
  if (block === "overlap") {
    fail("CONFLICT", "The tool is already lent out on some of those days.");
  }
}

async function changeLoan(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  party: Party,
  to: "approved" | "declined" | "cancelled" | "returned",
  extraChecks?: (loan: Doc<"loans">, today: string) => Promise<void> | void,
): Promise<null> {
  const me = await requireUser(ctx);
  await enforceLimit(ctx, "changeLoan", me);
  const loan = await loadLoanFor(ctx, loanId, me, party);
  // The state is checked first, so a repeated click says "already approved"
  // instead of tripping over the loan's own dates.
  assertCanTransition(loan.status, to);
  await extraChecks?.(loan, todayUtc());
  await transitionLoan(ctx, loan, to);
  return null;
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  returns: v.id("loans"),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    await enforceLimit(ctx, "requestLoan", me);

    const today = todayUtc();
    const dateErrors = checkLoanDates(args, today);
    const message = dateErrors.startDate ?? dateErrors.endDate;
    if (message) fail("INVALID", message);

    const tool = await ctx.db.get(args.toolId);
    if (tool === null) fail("NOT_FOUND", "That tool does not exist.");
    if (tool.ownerId === me._id) {
      fail("FORBIDDEN", "You can't request your own tool.");
    }
    // Each request emails the lender, so one pair gets its own daily limit.
    await enforceLimit(ctx, "requestPerLender", me, tool.ownerId);

    const alreadyAsked = await ctx.db
      .query("loans")
      .withIndex("by_tool_borrower_status", (q) =>
        q.eq("toolId", tool._id).eq("borrowerId", me._id).eq("status", "pending"),
      )
      .first();
    if (alreadyAsked !== null) {
      fail("CONFLICT", "You already have a request waiting for this tool.");
    }
    await assertDatesFree(ctx, { ...args, toolId: tool._id }, today);

    return createLoan(ctx, {
      toolId: tool._id,
      toolName: tool.name,
      lenderId: tool.ownerId,
      borrowerId: me._id,
      startDate: args.startDate,
      endDate: args.endDate,
    });
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: (ctx, args) =>
    changeLoan(ctx, args.loanId, "lender", "approved", async (loan, today) => {
      if (loan.endDate < today) {
        fail("CONFLICT", "The dates of this request have already passed.");
      }
      // Other pending requests for the same days stay pending; they are
      // refused here when someone tries to approve them later.
      await assertDatesFree(ctx, loan, today);
    }),
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: (ctx, args) => changeLoan(ctx, args.loanId, "lender", "declined"),
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: (ctx, args) => changeLoan(ctx, args.loanId, "borrower", "cancelled"),
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: (ctx, args) =>
    changeLoan(ctx, args.loanId, "lender", "returned", (loan, today) => {
      if (loan.startDate > today) {
        fail("CONFLICT", "This loan hasn't started yet, so it can't be returned.");
      }
    }),
});

// Names only: emails never leave the server.
async function nameOf(ctx: QueryCtx, userId: Id<"users">): Promise<string> {
  return (await ctx.db.get(userId))?.name ?? "A neighbor";
}

export const listMyRequests = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(loanRowValidator),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const today = todayUtc();
    const result = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (loan) => ({
        _id: loan._id,
        _creationTime: loan._creationTime,
        toolName: loan.toolName,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        isOverdue: isOverdue(loan, today),
        otherName: await nameOf(ctx, loan.lenderId),
      })),
    );
    return { ...result, page };
  },
});

export const listIncoming = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(loanRowValidator),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const today = todayUtc();
    const result = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .order("desc")
      .paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (loan) => ({
        _id: loan._id,
        _creationTime: loan._creationTime,
        toolName: loan.toolName,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        isOverdue: isOverdue(loan, today),
        otherName: await nameOf(ctx, loan.borrowerId),
      })),
    );
    return { ...result, page };
  },
});

// Spec 007 / US-21: what the automation did for one loan. Only the two people
// on it and admins may read it. The loan is loaded first, then the caller is
// checked against it. Nothing here carries an email, a name or an error code:
// a failure is just "failed", and the admin page has the detail.
const ACTIVITY_LIMIT = 10;

export const activity = query({
  args: { loanId: v.id("loans") },
  returns: v.array(
    v.object({
      type: deliveryTypeValidator,
      status: v.union(v.literal("sent"), v.literal("failed")),
      at: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (loan === null) fail("NOT_FOUND", "That request does not exist.");
    const isParty = loan.lenderId === me._id || loan.borrowerId === me._id;
    if (!isParty && me.role !== "admin") {
      fail("FORBIDDEN", "You can't see this request's activity.");
    }

    // Queued and in-flight rows are left out: nothing has happened yet. Each
    // status is read newest first from its own index range, so a long run of
    // daily reminders cannot push a failure out of view or make this slow.
    const latest = async (status: "sent" | "failed") =>
      ctx.db
        .query("deliveries")
        .withIndex("by_loan_status_updatedAt", (q) =>
          q.eq("loanId", loan._id).eq("status", status),
        )
        .order("desc")
        .take(ACTIVITY_LIMIT);
    const rows = [...(await latest("sent")), ...(await latest("failed"))];
    return rows
      .map((row) => ({
        type: row.type,
        status: row.status === "failed" ? ("failed" as const) : ("sent" as const),
        at: row.sentAt ?? row.updatedAt,
      }))
      .sort((a, b) => b.at - a.at)
      .slice(0, ACTIVITY_LIMIT);
  },
});
