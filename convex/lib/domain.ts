import { v, type VLiteral, type VUnion } from "convex/values";

// The lists below are the single source of truth: the schema, the function
// validators and the UI all read them from here.

export const CATEGORIES = [
  "power-tools",
  "hand-tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export const CONDITIONS = ["like-new", "good", "fair"] as const;
export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
  "returned",
] as const;
export const ROLES = ["user", "admin"] as const;

export const LOAN_LIMITS = {
  maxLoanDays: 30,
  // Not in the spec: stops a request for a date decades away.
  maxDaysAhead: 365,
} as const;

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type LoanStatus = (typeof LOAN_STATUSES)[number];
export type Role = (typeof ROLES)[number];

export const TOOL_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  descriptionMin: 10,
  descriptionMax: 500,
  maxListingsPerUser: 100,
} as const;

// v.union needs a tuple type; building it from a list needs one cast.
function oneOf<T extends string>(values: readonly T[]) {
  return v.union(...values.map((value) => v.literal(value))) as VUnion<
    T,
    VLiteral<T>[]
  >;
}

export const categoryValidator = oneOf(CATEGORIES);
export const conditionValidator = oneOf(CONDITIONS);
export const loanStatusValidator = oneOf(LOAN_STATUSES);
export const roleValidator = oneOf(ROLES);

// Spec 008: what the audit log can record. Fixed lists, so no free text (and
// no emails or names) can ever end up in it.
export const AUDIT_ACTIONS = [
  "role.changed",
  "listing.removed",
  "lender.trust_changed",
  "delivery.retried",
] as const;
export const AUDIT_DETAILS = ["trusted", "untrusted", "user", "admin"] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditDetail = (typeof AUDIT_DETAILS)[number];

export const auditActionValidator = oneOf(AUDIT_ACTIONS);
export const auditDetailValidator = oneOf(AUDIT_DETAILS);
