import { DAY, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { fail } from "./errors";

// Every limit is counted per signed-in user. requestLoan is the strictest
// because each request emails someone.
const rateLimiter = new RateLimiter(components.rateLimiter, {
  createListing: { kind: "fixed window", rate: 20, period: HOUR },
  editListing: { kind: "fixed window", rate: 60, period: HOUR },
  requestLoan: { kind: "fixed window", rate: 10, period: HOUR },
  changeLoan: { kind: "fixed window", rate: 60, period: HOUR },
  adminAction: { kind: "fixed window", rate: 120, period: HOUR },
  // One borrower asking one lender again and again (request, cancel, repeat).
  requestPerLender: { kind: "fixed window", rate: 5, period: DAY },
});

export type LimitName =
  | "createListing"
  | "editListing"
  | "requestLoan"
  | "changeLoan"
  | "adminAction"
  | "requestPerLender";

// Call right after requireUser and before doing any work. A refusal throws, so
// the whole mutation rolls back: it uses no allowance and changes no data.
// If the limiter itself breaks, the error stops the write too (fails closed);
// reads never go through here.
export async function enforceLimit(
  ctx: MutationCtx,
  name: LimitName,
  user: Doc<"users">,
  // Narrows a limit to one pair, such as a borrower and one lender.
  scope?: string,
): Promise<void> {
  const key = scope ? `${user._id}:${scope}` : user._id;
  const status = await rateLimiter.limit(ctx, name, { key });
  if (!status.ok) {
    const retryAfterSeconds = Math.ceil(status.retryAfter / 1000);
    fail("RATE_LIMITED", `You are doing that too often. Try again in ${describeWait(retryAfterSeconds)}.`, {
      retryAfterSeconds,
    });
  }
}

function describeWait(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 90) return `${minutes} minutes`;
  return `${Math.ceil(minutes / 60)} hours`;
}
