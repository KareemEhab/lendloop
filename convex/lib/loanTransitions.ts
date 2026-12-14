import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { LoanStatus } from "./domain";
import { enqueueNotification } from "./deliveries";
import { fail } from "./errors";

// BR-2: the only state changes that exist.
const ALLOWED: Record<LoanStatus, readonly LoanStatus[]> = {
  pending: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  cancelled: [],
  returned: [],
};

export function assertCanTransition(from: LoanStatus, to: LoanStatus): void {
  if (!ALLOWED[from].includes(to)) {
    fail(
      "CONFLICT",
      from === to
        ? `This request is already ${from}.`
        : `A ${from} request can't become ${to}.`,
    );
  }
}

// Every loan is created and changed here and nowhere else. Each change also
// queues the message the other person should get, in the same mutation (spec 005).
export async function createLoan(
  ctx: MutationCtx,
  loan: Omit<Doc<"loans">, "_id" | "_creationTime" | "status">,
): Promise<Id<"loans">> {
  const loanId = await ctx.db.insert("loans", { ...loan, status: "pending" });
  await enqueueNotification(ctx, loanId, "loan.created", loan.lenderId);
  return loanId;
}

const EVENT_TYPES = {
  approved: "loan.approved",
  declined: "loan.declined",
  cancelled: "loan.cancelled",
  returned: "loan.returned",
} as const;

export async function transitionLoan(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  to: Exclude<LoanStatus, "pending">,
  // A cancel caused by the listing being removed tells the borrower. A cancel
  // by the borrower tells the lender.
  options: { listingRemoved?: boolean } = {},
): Promise<void> {
  assertCanTransition(loan.status, to);
  await ctx.db.patch(loan._id, { status: to });
  const toLender = to === "cancelled" && !options.listingRemoved;
  await enqueueNotification(
    ctx,
    loan._id,
    EVENT_TYPES[to],
    toLender ? loan.lenderId : loan.borrowerId,
  );
}
