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
