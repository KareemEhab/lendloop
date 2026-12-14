import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { LoanStatus } from "./domain";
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

// Every loan is created and changed here and nowhere else (spec 005 adds its
// delivery event to these two functions, in the same mutation).
export async function createLoan(
  ctx: MutationCtx,
  loan: Omit<Doc<"loans">, "_id" | "_creationTime" | "status">,
): Promise<Id<"loans">> {
  return ctx.db.insert("loans", { ...loan, status: "pending" });
}

export async function transitionLoan(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  to: LoanStatus,
): Promise<void> {
  assertCanTransition(loan.status, to);
  await ctx.db.patch(loan._id, { status: to });
}
