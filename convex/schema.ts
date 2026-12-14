import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  auditActionValidator,
  auditDetailValidator,
  categoryValidator,
  conditionValidator,
  deliveryKindValidator,
  deliveryStatusValidator,
  deliveryTypeValidator,
  errorCodeValidator,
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

  // One row per message a person should receive (spec 005). Holds no email or
  // name: the recipient is read from users only at the moment of sending.
  deliveries: defineTable({
    key: v.string(),
    kind: deliveryKindValidator,
    type: deliveryTypeValidator,
    loanId: v.id("loans"),
    recipientId: v.id("users"),
    status: deliveryStatusValidator,
    dispatchAttempts: v.number(),
    claimedUntil: v.optional(v.number()),
    claimId: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    errorCode: v.optional(errorCodeValidator),
    updatedAt: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"])
    // loans.activity: the newest sent or failed rows of one loan.
    .index("by_loan_status_updatedAt", ["loanId", "status", "updatedAt"])
    .index("by_status_updatedAt", ["status", "updatedAt"]),

  // What the n8n error workflow reports. Unique per workflow and execution.
  automationFailures: defineTable({
    workflow: v.string(),
    executionId: v.string(),
    errorCode: errorCodeValidator,
    deliveryId: v.optional(v.id("deliveries")),
    createdAt: v.number(),
  }).index("by_workflow_execution", ["workflow", "executionId"]),
});
