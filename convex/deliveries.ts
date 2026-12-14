import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { todayUtc } from "./lib/dates";
import {
  CLAIM_LEASE_MS,
  DISPATCH_RETRY_DELAYS_MS,
  MAX_DISPATCH_ATTEMPTS,
  QUEUED_STUCK_AFTER_MS,
  STUCK_AFTER_MS,
  findByKey,
  reminderKey,
} from "./lib/deliveries";
import { errorCodeValidator, type DeliveryErrorCode } from "./lib/domain";
import { isOverdue } from "./lib/loanRules";
import { isUsableSecret, signedHeaders } from "./lib/signing";

// The path n8n's webhook is checked against. Fixed, never taken from the URL.
export const LOAN_EVENTS_PATH = "/loan-events";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_OVERDUE_LOANS = 100;
// A bound on rows read in one call, so a pile of already-reminded loans
// cannot make the endpoint slow.
const MAX_OVERDUE_SCAN = 500;

// ---------------------------------------------------------------------------
// Sending an event to n8n
// ---------------------------------------------------------------------------

const payloadValidator = v.object({
  eventId: v.string(),
  type: v.string(),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  recipient: v.object({ name: v.string(), email: v.string() }),
});

// Counts the attempt and builds the message. Returns null when there is
// nothing to send: n8n already has it, or the person has no email.
export const begin = internalMutation({
  args: { deliveryId: v.id("deliveries") },
  returns: v.union(v.null(), v.object({ attempt: v.number(), payload: payloadValidator })),
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (delivery === null || delivery.status !== "queued") return null;
    const attempt = delivery.dispatchAttempts + 1;
    const loan = await ctx.db.get(delivery.loanId);
    const recipient = await ctx.db.get(delivery.recipientId);
    const email = recipient?.email;
    if (loan === null || recipient === null || !email) {
      await ctx.db.patch(delivery._id, {
        status: "failed",
        dispatchAttempts: attempt,
        errorCode: "NO_EMAIL",
        updatedAt: Date.now(),
      });
      return null;
    }
    await ctx.db.patch(delivery._id, { dispatchAttempts: attempt, updatedAt: Date.now() });
    return {
      attempt,
      // Exactly these keys and nothing else leave Convex.
      payload: {
        eventId: delivery.key,
        type: delivery.type,
        toolName: loan.toolName,
        startDate: loan.startDate,
        endDate: loan.endDate,
        recipient: { name: recipient.name, email },
      },
    };
  },
});

type Outcome =
  | { kind: "dispatched" }
  | { kind: "retry"; errorCode: DeliveryErrorCode }
  | { kind: "fatal"; errorCode: DeliveryErrorCode };

// 2xx is delivered. Network errors, timeouts, 429 and 5xx may pass on their
// own, so they are retried. Any other answer will not change: fail at once.
async function post(url: string, secret: string, rawBody: string): Promise<Outcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: await signedHeaders({ secret, path: LOAN_EVENTS_PATH, rawBody }),
      body: rawBody,
      signal: controller.signal,
      // A redirect could carry the signed body somewhere else.
      redirect: "manual",
    });
    if (response.status >= 200 && response.status < 300) return { kind: "dispatched" };
    if (response.status === 429 || response.status >= 500) {
      return { kind: "retry", errorCode: "UNREACHABLE" };
    }
    return { kind: "fatal", errorCode: "REJECTED" };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return { kind: "retry", errorCode: timedOut ? "TIMED_OUT" : "UNREACHABLE" };
  } finally {
    clearTimeout(timer);
  }
}

function configuredUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

// Never throws: a problem with n8n must not break the action that queued it.
export const dispatch = internalAction({
  args: { deliveryId: v.id("deliveries") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const deliveryId = args.deliveryId;
    const begun = await ctx.runMutation(internal.deliveries.begin, { deliveryId });
    if (begun === null) return null;

    const url = configuredUrl(process.env.N8N_WEBHOOK_URL);
    const secret = process.env.CONVEX_TO_N8N_SECRET;
    // Nothing to retry until someone fixes the setting, so fail where it shows.
    const outcome: Outcome =
      url === null || !isUsableSecret(secret)
        ? { kind: "fatal", errorCode: "UNREACHABLE" }
        : await post(url, secret, JSON.stringify(begun.payload));
    await ctx.runMutation(internal.deliveries.recordOutcome, { deliveryId, outcome });
    return null;
  },
});

export const recordOutcome = internalMutation({
  args: {
    deliveryId: v.id("deliveries"),
    outcome: v.union(
      v.object({ kind: v.literal("dispatched") }),
      v.object({ kind: v.literal("retry"), errorCode: errorCodeValidator }),
      v.object({ kind: v.literal("fatal"), errorCode: errorCodeValidator }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    // n8n may already have claimed it before this answer arrived. Never go back.
    if (delivery === null || delivery.status !== "queued") return null;
    const { outcome } = args;
    const now = Date.now();
    if (outcome.kind === "dispatched") {
      await ctx.db.patch(delivery._id, { status: "dispatched", updatedAt: now });
    } else if (outcome.kind === "fatal" || delivery.dispatchAttempts >= MAX_DISPATCH_ATTEMPTS) {
      await ctx.db.patch(delivery._id, {
        status: "failed",
        errorCode: outcome.errorCode,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(delivery._id, { errorCode: outcome.errorCode, updatedAt: now });
      await ctx.scheduler.runAfter(
        DISPATCH_RETRY_DELAYS_MS[delivery.dispatchAttempts - 1],
        internal.deliveries.dispatch,
        { deliveryId: delivery._id },
      );
    }
    return null;
  },
});

// Cron, every 10 minutes: what n8n never finished.
export const sweepStuck = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const cutoff = now - STUCK_AFTER_MS;
    const dispatched = await ctx.db
      .query("deliveries")
      .withIndex("by_status_updatedAt", (q) => q.eq("status", "dispatched").lt("updatedAt", cutoff))
      .take(100);
    const claimed = await ctx.db
      .query("deliveries")
      .withIndex("by_status_updatedAt", (q) => q.eq("status", "claimed").lt("updatedAt", cutoff))
      .take(100);
    // An action runs at most once. If it died after `begin`, the row would
    // stay queued forever. The cutoff is longer than the longest retry wait.
    const queued = await ctx.db
      .query("deliveries")
      .withIndex("by_status_updatedAt", (q) =>
        q.eq("status", "queued").lt("updatedAt", now - QUEUED_STUCK_AFTER_MS),
      )
      .take(100);
    for (const delivery of [...dispatched, ...claimed, ...queued]) {
      if (delivery.status === "claimed" && (delivery.claimedUntil ?? 0) > now) continue;
      await resendOrFail(ctx, delivery);
    }
    return null;
  },
});

async function resendOrFail(ctx: MutationCtx, delivery: Doc<"deliveries">): Promise<void> {
  const now = Date.now();
  // Reminders are not sent again: the next daily run covers them.
  if (delivery.kind === "reminder" || delivery.dispatchAttempts >= MAX_DISPATCH_ATTEMPTS) {
    await ctx.db.patch(delivery._id, {
      status: "failed",
      errorCode: delivery.errorCode ?? "TIMED_OUT",
      updatedAt: now,
    });
    return;
  }
  await ctx.db.patch(delivery._id, {
    status: "queued",
    claimId: undefined,
    claimedUntil: undefined,
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.deliveries.dispatch, { deliveryId: delivery._id });
}

// ---------------------------------------------------------------------------
// What n8n calls (convex/http.ts checks the signature first)
// ---------------------------------------------------------------------------

// Succeeds unless the message is already sent (final) or another run holds a
// live claim. A failed message can be claimed again, so a reminder that failed
// is retried by the next run on the same day. The same claimId may claim again, so a retried HTTP call
// is harmless. Two claims cannot both win: mutations run one at a time.
async function applyClaim(
  ctx: MutationCtx,
  delivery: Doc<"deliveries">,
  claimId: string,
): Promise<boolean> {
  if (delivery.status === "sent") return false;
  const now = Date.now();
  if (
    delivery.status === "claimed" &&
    delivery.claimId !== claimId &&
    (delivery.claimedUntil ?? 0) > now
  ) {
    return false;
  }
  await ctx.db.patch(delivery._id, {
    status: "claimed",
    claimId,
    claimedUntil: now + CLAIM_LEASE_MS,
    errorCode: undefined,
    updatedAt: now,
  });
  return true;
}

export const claimNotification = internalMutation({
  args: { eventId: v.string(), claimId: v.string() },
  returns: v.object({ claimed: v.boolean() }),
  handler: async (ctx, args) => {
    const delivery = await findByKey(ctx, args.eventId);
    if (delivery === null || delivery.kind !== "notification") return { claimed: false };
    return { claimed: await applyClaim(ctx, delivery, args.claimId) };
  },
});

export const claimReminder = internalMutation({
  args: { loanId: v.string(), date: v.string(), claimId: v.string() },
  returns: v.object({ claimed: v.boolean(), eventId: v.string() }),
  handler: async (ctx, args) => {
    const eventId = reminderKey(args.loanId, args.date);
    // Only today's reminder can be claimed, and only while the loan is overdue.
    if (args.date !== todayUtc()) return { claimed: false, eventId };
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const loan = loanId === null ? null : await ctx.db.get(loanId);
    if (loan === null || !isOverdue(loan, args.date)) return { claimed: false, eventId };

    const existing = await findByKey(ctx, eventId);
    if (existing !== null) {
      return { claimed: await applyClaim(ctx, existing, args.claimId), eventId };
    }
    const now = Date.now();
    await ctx.db.insert("deliveries", {
      key: eventId,
      kind: "reminder",
      type: "loan.overdue",
      loanId: loan._id,
      recipientId: loan.borrowerId,
      status: "claimed",
      dispatchAttempts: 0,
      claimId: args.claimId,
      claimedUntil: now + CLAIM_LEASE_MS,
      updatedAt: now,
    });
    return { claimed: true, eventId };
  },
});

// Only the run that holds the claim may report. `sent` is final: a later
// `failed` never overwrites it, and reporting `sent` again changes nothing.
// A late `sent` from the same claim does replace `failed`: the email went out,
// and showing a failure would invite a duplicate retry.
export const reportResult = internalMutation({
  args: {
    eventId: v.string(),
    claimId: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    errorCode: v.optional(errorCodeValidator),
  },
  returns: v.object({ ok: v.boolean() }),
  handler: async (ctx, args) => {
    const delivery = await findByKey(ctx, args.eventId);
    if (delivery === null || delivery.claimId !== args.claimId) return { ok: false };
    if (delivery.status === "sent") return { ok: true };
    if (delivery.status === "failed" && args.status === "failed") return { ok: true };
    if (delivery.status !== "claimed" && delivery.status !== "failed") return { ok: false };
    const now = Date.now();
    if (args.status === "sent") {
      await ctx.db.patch(delivery._id, {
        status: "sent",
        sentAt: now,
        errorCode: undefined,
        claimedUntil: undefined,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(delivery._id, {
        status: "failed",
        errorCode: args.errorCode ?? "SEND_FAILED",
        claimedUntil: undefined,
        updatedAt: now,
      });
    }
    return { ok: true };
  },
});

// From the n8n error workflow. One row per workflow run, however often it is
// reported. A delivery that run was working on is failed too, so it shows on
// the admin page now and not after the lease runs out.
export const recordFailure = internalMutation({
  args: {
    workflow: v.string(),
    executionId: v.string(),
    errorCode: errorCodeValidator,
    eventId: v.optional(v.string()),
  },
  returns: v.object({ ok: v.boolean() }),
  handler: async (ctx, args) => {
    const known = await ctx.db
      .query("automationFailures")
      .withIndex("by_workflow_execution", (q) =>
        q.eq("workflow", args.workflow).eq("executionId", args.executionId),
      )
      .unique();
    if (known !== null) return { ok: true };

    const delivery = args.eventId ? await findByKey(ctx, args.eventId) : null;
    const now = Date.now();
    await ctx.db.insert("automationFailures", {
      workflow: args.workflow,
      executionId: args.executionId,
      errorCode: args.errorCode,
      deliveryId: delivery?._id,
      createdAt: now,
    });
    if (delivery !== null && delivery.status !== "sent" && delivery.status !== "failed") {
      await ctx.db.patch(delivery._id, {
        status: "failed",
        errorCode: args.errorCode,
        claimedUntil: undefined,
        updatedAt: now,
      });
    }
    return { ok: true };
  },
});

const overdueLoanValidator = v.object({
  loanId: v.string(),
  toolName: v.string(),
  endDate: v.string(),
  daysOverdue: v.number(),
  borrower: v.object({ name: v.string(), email: v.string() }),
});

export const listOverdue = internalQuery({
  args: {},
  returns: v.object({
    date: v.string(),
    loans: v.array(overdueLoanValidator),
    truncated: v.boolean(),
  }),
  handler: async (ctx) => {
    const today = todayUtc();
    const loans: Array<typeof overdueLoanValidator.type> = [];
    let truncated = false;
    let scanned = 0;
    const overdue = ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today));
    for await (const loan of overdue) {
      if (++scanned > MAX_OVERDUE_SCAN) {
        truncated = true;
        break;
      }
      const reminder = await findByKey(ctx, reminderKey(loan._id, today));
      if (reminder?.status === "sent") continue;
      if (loans.length >= MAX_OVERDUE_LOANS) {
        truncated = true;
        break;
      }
      const borrower: Doc<"users"> | null = await ctx.db.get(loan.borrowerId);
      const days = Math.round(
        (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${loan.endDate}T00:00:00Z`)) / 86_400_000,
      );
      loans.push({
        loanId: loan._id,
        toolName: loan.toolName,
        endDate: loan.endDate,
        daysOverdue: days,
        borrower: { name: borrower?.name ?? "Neighbor", email: borrower?.email ?? "" },
      });
    }
    return { date: today, loans, truncated };
  },
});
