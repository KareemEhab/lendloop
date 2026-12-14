/// <reference types="vite/client" />
// Shared helpers for the tests. The double extension keeps this file out of
// the Convex bundle, and out of the module list below.
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import type {
  Category,
  Condition,
  DeliveryErrorCode,
  DeliveryStatus,
  DeliveryType,
  LoanStatus,
  Role,
} from "./lib/domain";
import schema from "./schema";

export const modules = import.meta.glob([
  "./**/*.ts",
  "./**/*.js",
  "!./**/*.*.ts",
  "!./**/*.*.js",
]);

export type TestConvex = ReturnType<typeof newTest>;

export function newTest() {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  return t;
}

// Only Date is faked, so convex-test's own timers keep working.
export function setToday(day: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
}

type NewUser = {
  name: string;
  email?: string;
  role?: Role;
  isTrustedLender?: boolean;
};

// Inserts a user and returns a client that is signed in as them.
export async function addUser(t: TestConvex, user: NewUser) {
  const tokenIdentifier = `https://clerk.test|${user.name}`;
  const id = await t.run((ctx) =>
    ctx.db.insert("users", {
      tokenIdentifier,
      name: user.name,
      email: user.email ?? `${user.name.toLowerCase()}@example.com`,
      role: user.role ?? "user",
      isTrustedLender: user.isTrustedLender ?? false,
    }),
  );
  const as = t.withIdentity({
    subject: user.name,
    issuer: "https://clerk.test",
    tokenIdentifier,
    name: user.name,
  });
  return { id, as };
}

export function addTool(
  t: TestConvex,
  ownerId: Id<"users">,
  overrides: { name?: string; category?: Category; condition?: Condition } = {},
) {
  return t.run((ctx) =>
    ctx.db.insert("tools", {
      ownerId,
      name: overrides.name ?? "Cordless drill",
      category: overrides.category ?? "power-tools",
      condition: overrides.condition ?? "good",
      description: "Works well, comes with two batteries.",
    }),
  );
}

// Seeds a loan directly, in any state, without going through loans.request.
export function addLoan(
  t: TestConvex,
  loan: {
    toolId: Id<"tools">;
    lenderId: Id<"users">;
    borrowerId: Id<"users">;
    startDate: string;
    endDate: string;
    status: LoanStatus;
  },
) {
  return t.run((ctx) => ctx.db.insert("loans", { toolName: "Cordless drill", ...loan }));
}

// Seeds a delivery directly, in any state, without going through a loan change.
export function addDelivery(
  t: TestConvex,
  delivery: {
    loanId: Id<"loans">;
    recipientId: Id<"users">;
    key: string;
    status: DeliveryStatus;
    kind?: "notification" | "reminder";
    type?: DeliveryType;
    dispatchAttempts?: number;
    claimId?: string;
    claimedUntil?: number;
    errorCode?: DeliveryErrorCode;
    sentAt?: number;
    updatedAt?: number;
  },
) {
  return t.run((ctx) =>
    ctx.db.insert("deliveries", {
      kind: "notification",
      type: "loan.approved",
      dispatchAttempts: 0,
      updatedAt: Date.now(),
      ...delivery,
    }),
  );
}
