import { ConvexError } from "convex/values";

// Shows the plain message for errors a person can cause (spec rule 4) and a
// generic one for everything else, so internals never reach the screen.
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null && "message" in data) {
      const { message } = data;
      if (typeof message === "string") return message;
    }
  }
  return "Something went wrong. Please try again.";
}
