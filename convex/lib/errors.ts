import { ConvexError } from "convex/values";

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "CONFLICT"
  | "RATE_LIMITED";

// Errors a person can cause. Anything else stays a plain Error, which Convex
// hides from the client in production.
export function fail(
  code: ErrorCode,
  message: string,
  extra: { retryAfterSeconds?: number } = {},
): never {
  throw new ConvexError({ code, message, ...extra });
}
