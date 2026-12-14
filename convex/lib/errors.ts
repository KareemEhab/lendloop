import { ConvexError } from "convex/values";

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "CONFLICT";

// Errors a person can cause. Anything else stays a plain Error, which Convex
// hides from the client in production.
export function fail(code: ErrorCode, message: string): never {
  throw new ConvexError({ code, message });
}
