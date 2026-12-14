import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { DeliveryType } from "./domain";

// Spec 005 section 3: after the first try, wait 10s, 1m, 5m and 30m.
export const DISPATCH_RETRY_DELAYS_MS = [10_000, 60_000, 300_000, 1_800_000] as const;
export const MAX_DISPATCH_ATTEMPTS = DISPATCH_RETRY_DELAYS_MS.length + 1;
// How long one n8n run owns a delivery while it sends the email.
export const CLAIM_LEASE_MS = 10 * 60 * 1000;
// Anything stuck this long is sent again, or failed.
export const STUCK_AFTER_MS = 30 * 60 * 1000;
// A queued row waits at most 30 minutes between tries; past this, its action died.
export const QUEUED_STUCK_AFTER_MS = 60 * 60 * 1000;

export function notificationKey(loanId: string, type: DeliveryType): string {
  return `${loanId}:${type}`;
}

export function reminderKey(loanId: string, day: string): string {
  return `reminder:${loanId}:${day}`;
}

// Called by createLoan and transitionLoan, inside the same mutation as the
// state change, so one cannot be saved without the other. Each state happens
// once per loan, so the key is unique; the check makes a repeat harmless.
export async function enqueueNotification(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  type: DeliveryType,
  recipientId: Id<"users">,
): Promise<void> {
  const key = notificationKey(loanId, type);
  const existing = await ctx.db
    .query("deliveries")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing !== null) return;
  const deliveryId = await ctx.db.insert("deliveries", {
    key,
    kind: "notification",
    type,
    loanId,
    recipientId,
    status: "queued",
    dispatchAttempts: 0,
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.deliveries.dispatch, { deliveryId });
}

export async function findByKey(
  ctx: Pick<QueryCtx, "db">,
  key: string,
): Promise<Doc<"deliveries"> | null> {
  return ctx.db
    .query("deliveries")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}
