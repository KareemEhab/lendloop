import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { addDelivery, addLoan, addTool, addUser, newTest, setToday } from "./test.setup";

const TODAY = "2026-03-10";
const page = { paginationOpts: { numItems: 20, cursor: null } };

beforeEach(() => setToday(TODAY));
afterEach(() => vi.useRealTimers());

async function setup() {
  const t = newTest();
  const maya = await addUser(t, { name: "Maya" });
  const omar = await addUser(t, { name: "Omar" });
  const root = await addUser(t, { name: "Root", role: "admin" });
  const toolId = await addTool(t, maya.id);
  return { t, maya, omar, root, toolId };
}
type S = Awaited<ReturnType<typeof setup>>;

const loanOn = (s: S, status: "pending" | "approved" | "returned", start = "2026-03-08", end = "2026-03-12") =>
  addLoan(s.t, {
    toolId: s.toolId,
    lenderId: s.maya.id,
    borrowerId: s.omar.id,
    startDate: start,
    endDate: end,
    status,
  });

const auditRows = (s: S) => s.t.run((ctx) => ctx.db.query("auditLog").collect());

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code;
  }
  return "NO_ERROR";
}

// Every admin function, called with the same sort of arguments.
function calls(s: S) {
  return {
    removeListing: (who: { as: typeof s.root.as } | null) =>
      (who?.as ?? s.t).mutation(api.admin.removeListing, { toolId: s.toolId }),
    setTrustedLender: (who: { as: typeof s.root.as } | null) =>
      (who?.as ?? s.t).mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: true }),
    listLoans: (who: { as: typeof s.root.as } | null) =>
      (who?.as ?? s.t).query(api.admin.listLoans, page),
    listLenders: (who: { as: typeof s.root.as } | null) =>
      (who?.as ?? s.t).query(api.admin.listLenders, page),
    listAudit: (who: { as: typeof s.root.as } | null) =>
      (who?.as ?? s.t).query(api.admin.listAudit, page),
  };
}

describe("every admin function", () => {
  for (const name of [
    "removeListing",
    "setTrustedLender",
    "listLoans",
    "listLenders",
    "listAudit",
  ] as const) {
    it(`${name} refuses signed-out callers, users, and a user who owns the tool`, async () => {
      const s = await setup();
      const call = calls(s)[name];
      expect(await codeOf(call(null))).toBe("UNAUTHENTICATED");
      expect(await codeOf(call(s.omar))).toBe("FORBIDDEN");
      expect(await codeOf(call(s.maya))).toBe("FORBIDDEN");
      expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).not.toBeNull();
      expect((await s.t.run((ctx) => ctx.db.get(s.maya.id)))?.isTrustedLender).toBe(false);
      expect(await auditRows(s)).toEqual([]);
    });
  }
});

describe("admin.removeListing", () => {
  it("cancels pending requests, deletes the tool and writes one audit row", async () => {
    const s = await setup();
    const pending = await loanOn(s, "pending", "2026-03-20", "2026-03-22");
    const returned = await loanOn(s, "returned", "2026-03-01", "2026-03-03");

    await s.root.as.mutation(api.admin.removeListing, { toolId: s.toolId });

    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).toBeNull();
    expect((await s.t.run((ctx) => ctx.db.get(pending)))?.status).toBe("cancelled");
    expect((await s.t.run((ctx) => ctx.db.get(returned)))?.status).toBe("returned");
    const rows = await auditRows(s);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: s.root.id,
      action: "listing.removed",
      targetId: s.toolId,
    });
    expect(await s.t.query(api.tools.listPublic, {})).toEqual([]);
  });

  it("keeps an approved loan, which the lender can still return", async () => {
    const s = await setup();
    const approved = await loanOn(s, "approved");

    await s.root.as.mutation(api.admin.removeListing, { toolId: s.toolId });

    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).toBeNull();
    expect((await s.t.run((ctx) => ctx.db.get(approved)))?.status).toBe("approved");
    await s.maya.as.mutation(api.loans.markReturned, { loanId: approved });
    expect((await s.t.run((ctx) => ctx.db.get(approved)))?.status).toBe("returned");
  });

  it("reports a missing tool and writes no audit row", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.toolId));
    expect(await codeOf(s.root.as.mutation(api.admin.removeListing, { toolId: s.toolId }))).toBe(
      "NOT_FOUND",
    );
    expect(await auditRows(s)).toEqual([]);
  });

  it("is limited to 120 admin actions an hour", async () => {
    const s = await setup();
    for (let i = 0; i < 120; i++) {
      await s.root.as.mutation(api.admin.setTrustedLender, {
        userId: s.maya.id,
        isTrusted: i % 2 === 0,
      });
    }
    expect(
      await codeOf(
        s.root.as.mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: true }),
      ),
    ).toBe("RATE_LIMITED");
  });
});

describe("admin.listLoans", () => {
  it("shows tool, both names, dates, status and overdue, with no emails", async () => {
    const s = await setup();
    await loanOn(s, "approved", "2026-03-01", "2026-03-05");
    const { page: rows } = await s.root.as.query(api.admin.listLoans, page);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      toolName: "Cordless drill",
      toolRemoved: false,
      lenderName: "Maya",
      borrowerName: "Omar",
      startDate: "2026-03-01",
      endDate: "2026-03-05",
      status: "approved",
      isOverdue: true,
    });
    expect(JSON.stringify(rows)).not.toContain("@");
  });

  it("filters by status and marks a removed listing", async () => {
    const s = await setup();
    await loanOn(s, "approved");
    await loanOn(s, "returned", "2026-03-01", "2026-03-02");
    await s.root.as.mutation(api.admin.removeListing, { toolId: s.toolId });

    const approved = await s.root.as.query(api.admin.listLoans, { ...page, status: "approved" });
    expect(approved.page.map((r) => r.status)).toEqual(["approved"]);
    expect(approved.page[0].toolRemoved).toBe(true);
    const pending = await s.root.as.query(api.admin.listLoans, { ...page, status: "pending" });
    expect(pending.page).toEqual([]);
  });

  it("is paginated", async () => {
    const s = await setup();
    await loanOn(s, "returned", "2026-03-01", "2026-03-02");
    await loanOn(s, "returned", "2026-03-03", "2026-03-04");
    const first = await s.root.as.query(api.admin.listLoans, {
      paginationOpts: { numItems: 1, cursor: null },
    });
    expect(first.page).toHaveLength(1);
    expect(first.isDone).toBe(false);
  });
});

describe("admin.listLenders and admin.setTrustedLender", () => {
  it("lists people with their trusted state and no emails", async () => {
    const s = await setup();
    const { page: rows } = await s.root.as.query(api.admin.listLenders, page);
    expect(rows.map((r) => r.name).sort()).toEqual(["Maya", "Omar", "Root"]);
    expect(Object.keys(rows[0]).sort()).toEqual(["_id", "isTrustedLender", "name"]);
  });

  it("switches trust on and off, with one audit row each, and the board follows", async () => {
    const s = await setup();
    const trusted = async () =>
      (await s.omar.as.query(api.tools.list, page)).page[0].owner.isTrustedLender;
    expect(await trusted()).toBe(false);

    await s.root.as.mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: true });
    expect(await trusted()).toBe(true);
    await s.root.as.mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: false });
    expect(await trusted()).toBe(false);

    const rows = await auditRows(s);
    expect(rows.map((r) => [r.action, r.detail, r.targetId, r.actorId])).toEqual([
      ["lender.trust_changed", "trusted", s.maya.id, s.root.id],
      ["lender.trust_changed", "untrusted", s.maya.id, s.root.id],
    ]);
  });

  it("changes nothing and logs nothing when the value is already set", async () => {
    const s = await setup();
    await s.root.as.mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: false });
    expect(await auditRows(s)).toEqual([]);
  });

  it("reports a missing person", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.omar.id));
    expect(
      await codeOf(
        s.root.as.mutation(api.admin.setTrustedLender, { userId: s.omar.id, isTrusted: true }),
      ),
    ).toBe("NOT_FOUND");
    expect(await auditRows(s)).toEqual([]);
  });
});

describe("admin.listAudit", () => {
  it("shows actors and targets by name, the operator as null, newest first", async () => {
    const s = await setup();
    await s.t.mutation((await import("./_generated/api")).internal.users.setRole, {
      email: "omar@example.com",
      role: "admin",
    });
    vi.setSystemTime(new Date("2026-03-10T13:00:00Z"));
    await s.root.as.mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: true });
    await s.root.as.mutation(api.admin.removeListing, { toolId: s.toolId });

    const { page: rows } = await s.root.as.query(api.admin.listAudit, page);
    expect(rows.map((r) => r.action)).toEqual([
      "listing.removed",
      "lender.trust_changed",
      "role.changed",
    ]);
    expect(rows[1]).toMatchObject({ actorName: "Root", targetName: "Maya", detail: "trusted" });
    expect(rows[2]).toMatchObject({ actorName: null, targetName: "Omar", detail: "admin" });
    expect(rows[0].targetName).toBeNull();
    expect(JSON.stringify(rows)).not.toContain("@");
  });
});

// ---------------------------------------------------------------------------
// Automation tab (spec 005 section 5)
// ---------------------------------------------------------------------------

const failedDelivery = (
  s: S,
  overrides: Partial<Parameters<typeof addDelivery>[1]> = {},
) =>
  loanOn(s, "approved").then((loanId) =>
    addDelivery(s.t, {
      loanId,
      recipientId: s.omar.id,
      key: `${loanId}:loan.approved`,
      status: "failed",
      dispatchAttempts: 5,
      errorCode: "UNREACHABLE",
      claimId: "run-a",
      ...overrides,
    }),
  );

describe("automation functions", () => {
  for (const name of ["retryDelivery", "listFailedDeliveries", "listWorkflowFailures"] as const) {
    it(`${name} refuses signed-out callers, users, and the lender and borrower on the loan`, async () => {
      const s = await setup();
      const deliveryId = await failedDelivery(s);
      const call = (who: { as: typeof s.root.as } | null) => {
        const client = who?.as ?? s.t;
        return name === "retryDelivery"
          ? client.mutation(api.admin.retryDelivery, { deliveryId })
          : client.query(api.admin[name], page);
      };
      expect(await codeOf(call(null))).toBe("UNAUTHENTICATED");
      expect(await codeOf(call(s.omar))).toBe("FORBIDDEN");
      expect(await codeOf(call(s.maya))).toBe("FORBIDDEN");
      expect((await s.t.run((ctx) => ctx.db.get(deliveryId)))?.status).toBe("failed");
      expect(await auditRows(s)).toEqual([]);
    });
  }
});

describe("admin.retryDelivery", () => {
  it("puts a failed notification back in the queue, schedules a send and writes one audit row", async () => {
    const s = await setup();
    const deliveryId = await failedDelivery(s);

    await s.root.as.mutation(api.admin.retryDelivery, { deliveryId });

    const row = await s.t.run((ctx) => ctx.db.get(deliveryId));
    expect(row).toMatchObject({ status: "queued", dispatchAttempts: 0 });
    expect(row).not.toHaveProperty("errorCode");
    expect(row).not.toHaveProperty("claimId");
    const jobs = await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.filter((job) => job.name.endsWith("deliveries:dispatch"))).toHaveLength(1);
    const rows = await auditRows(s);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: s.root.id,
      action: "delivery.retried",
      targetId: deliveryId,
    });
  });

  it("sends the message again with a fresh set of attempts", async () => {
    const s = await setup();
    const deliveryId = await failedDelivery(s);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    process.env.N8N_WEBHOOK_URL = "https://n8n.example.test/webhook/loan-events";
    process.env.CONVEX_TO_N8N_SECRET = "z".repeat(40);
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      await s.root.as.mutation(api.admin.retryDelivery, { deliveryId });
      await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.unstubAllGlobals();
      delete process.env.N8N_WEBHOOK_URL;
      delete process.env.CONVEX_TO_N8N_SECRET;
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await s.t.run((ctx) => ctx.db.get(deliveryId))).toMatchObject({
      status: "dispatched",
      dispatchAttempts: 1,
    });
  });

  it("refuses a message that is not failed, and a repeated click", async () => {
    const s = await setup();
    for (const status of ["queued", "dispatched", "claimed", "sent"] as const) {
      const deliveryId = await failedDelivery(s, { status, key: `k:${status}` });
      expect(await codeOf(s.root.as.mutation(api.admin.retryDelivery, { deliveryId }))).toBe("CONFLICT");
      expect((await s.t.run((ctx) => ctx.db.get(deliveryId)))?.status).toBe(status);
    }
    const failed = await failedDelivery(s, { key: "k:failed" });
    await s.root.as.mutation(api.admin.retryDelivery, { deliveryId: failed });
    expect(await codeOf(s.root.as.mutation(api.admin.retryDelivery, { deliveryId: failed }))).toBe(
      "CONFLICT",
    );
    expect(await auditRows(s)).toHaveLength(1);
  });

  it("refuses a reminder, which the next daily run covers", async () => {
    const s = await setup();
    const deliveryId = await failedDelivery(s, { kind: "reminder", type: "loan.overdue" });
    expect(await codeOf(s.root.as.mutation(api.admin.retryDelivery, { deliveryId }))).toBe("INVALID");
    expect((await s.t.run((ctx) => ctx.db.get(deliveryId)))?.status).toBe("failed");
    expect(await auditRows(s)).toEqual([]);
  });

  it("reports a missing delivery and writes no audit row", async () => {
    const s = await setup();
    const deliveryId = await failedDelivery(s);
    await s.t.run((ctx) => ctx.db.delete(deliveryId));
    expect(await codeOf(s.root.as.mutation(api.admin.retryDelivery, { deliveryId }))).toBe("NOT_FOUND");
    expect(await auditRows(s)).toEqual([]);
  });

  it("is limited by the admin action limit", async () => {
    const s = await setup();
    const deliveryId = await failedDelivery(s);
    for (let i = 0; i < 120; i++) {
      await s.root.as.mutation(api.admin.setTrustedLender, { userId: s.maya.id, isTrusted: i % 2 === 0 });
    }
    expect(await codeOf(s.root.as.mutation(api.admin.retryDelivery, { deliveryId }))).toBe("RATE_LIMITED");
    expect((await s.t.run((ctx) => ctx.db.get(deliveryId)))?.status).toBe("failed");
  });
});

describe("admin.listFailedDeliveries and admin.listWorkflowFailures", () => {
  it("lists only failed deliveries, newest first, with no emails, names or ids of people", async () => {
    const s = await setup();
    const older = await failedDelivery(s, { key: "k:1", updatedAt: Date.now() - 5000 });
    const newer = await failedDelivery(s, { key: "k:2", errorCode: "NO_EMAIL", updatedAt: Date.now() });
    await failedDelivery(s, { key: "k:3", status: "sent" });
    await failedDelivery(s, { key: "k:4", status: "queued" });

    const { page: rows } = await s.root.as.query(api.admin.listFailedDeliveries, page);
    expect(rows.map((row) => row._id)).toEqual([newer, older]);
    expect(rows[0]).toMatchObject({
      kind: "notification",
      type: "loan.approved",
      toolName: "Cordless drill",
      errorCode: "NO_EMAIL",
      attempts: 5,
    });
    expect(Object.keys(rows[0]).sort()).toEqual([
      "_id",
      "attempts",
      "errorCode",
      "kind",
      "toolName",
      "type",
      "updatedAt",
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/@|Maya|Omar/);
  });

  it("is paginated", async () => {
    const s = await setup();
    await failedDelivery(s, { key: "k:1" });
    await failedDelivery(s, { key: "k:2" });
    const first = await s.root.as.query(api.admin.listFailedDeliveries, {
      paginationOpts: { numItems: 1, cursor: null },
    });
    expect(first.page).toHaveLength(1);
    expect(first.isDone).toBe(false);
  });

  it("lists workflow failures, newest first, with a fixed error code only", async () => {
    const s = await setup();
    for (const [executionId, createdAt] of [["1", 100], ["2", 200]] as const) {
      await s.t.run((ctx) =>
        ctx.db.insert("automationFailures", {
          workflow: "LendLoop: overdue reminders",
          executionId,
          errorCode: "WORKFLOW_ERROR",
          createdAt,
        }),
      );
    }
    const { page: rows } = await s.root.as.query(api.admin.listWorkflowFailures, page);
    expect(rows.map((row) => row.executionId)).toEqual(["2", "1"]);
    expect(Object.keys(rows[0]).sort()).toEqual([
      "_id",
      "createdAt",
      "errorCode",
      "executionId",
      "workflow",
    ]);
  });
});
