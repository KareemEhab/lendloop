import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { writeAudit } from "./lib/audit";
import { roleValidator } from "./lib/domain";
import { fail } from "./lib/errors";

function normalizeEmail(email: string | undefined): string | undefined {
  const trimmed = email?.trim().toLowerCase();
  return trimmed ? trimmed : undefined;
}

// Called once after sign-in. Convex runs mutations one after another on the
// same data, so two calls at once still leave a single record.
export const ensureCurrent = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) {
      fail("UNAUTHENTICATED", "Sign in to continue.");
    }
    const email = normalizeEmail(identity.email);
    const name = identity.name?.trim() || "Neighbor";

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();

    if (existing === null) {
      await ctx.db.insert("users", {
        tokenIdentifier: identity.tokenIdentifier,
        name,
        email,
        role: "user",
        isTrustedLender: false,
      });
    } else if (existing.name !== name || existing.email !== email) {
      // Only name and email are refreshed. Role and trust are never touched.
      await ctx.db.patch(existing._id, { name, email });
    }
    return null;
  },
});

export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      name: v.string(),
      role: roleValidator,
      isTrustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();
    if (user === null) return null;
    return {
      name: user.name,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});

// US-04: the only way to change a role. Internal, so it can be run from the
// Convex CLI but never from a browser:
//   npx convex run users:setRole '{"email":"a@b.com","role":"admin"}'
export const setRole = internalMutation({
  args: { email: v.string(), role: roleValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);
    const matches = email
      ? await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", email))
          .take(2)
      : [];
    if (matches.length !== 1) {
      fail("NOT_FOUND", `Expected exactly one user, found ${matches.length}.`);
    }
    await ctx.db.patch(matches[0]._id, { role: args.role });
    // No actor: this runs from the Convex CLI, so the log shows "Operator".
    await writeAudit(ctx, {
      actorId: null,
      action: "role.changed",
      targetId: matches[0]._id,
      detail: args.role,
    });
    return null;
  },
});
