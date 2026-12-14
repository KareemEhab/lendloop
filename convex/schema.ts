import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  auditActionValidator,
  auditDetailValidator,
  categoryValidator,
  conditionValidator,
  loanStatusValidator,
  roleValidator,
} from "./lib/domain";

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role: roleValidator,
    isTrustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    // Kept so history survives a deleted listing.
    toolName: v.string(),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_lender", ["lenderId"])
    .index("by_borrower", ["borrowerId"])
    // One pending request per borrower per tool.
    .index("by_tool_borrower_status", ["toolId", "borrowerId", "status"])
    .index("by_status_endDate", ["status", "endDate"]),

  // Append-only: nothing updates or deletes a row. See convex/lib/audit.ts.
  auditLog: defineTable({
    // null means the Convex CLI (the operator), not a signed-in person.
    actorId: v.union(v.id("users"), v.null()),
    action: auditActionValidator,
    targetId: v.string(),
    detail: v.optional(auditDetailValidator),
    at: v.number(),
  }).index("by_at", ["at"]),
});
