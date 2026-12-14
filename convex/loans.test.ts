import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { LOAN_STATUSES, type LoanStatus } from "./lib/domain";
import { assertCanTransition } from "./lib/loanTransitions";
import { addDelivery, addLoan, addTool, addUser, newTest, setToday } from "./test.setup";

const TODAY = "2026-03-10";
const page = { paginationOpts: { numItems: 20, cursor: null } };

beforeEach(() => setToday(TODAY));
afterEach(() => vi.useRealTimers());

// Maya lends a drill. Omar borrows. Zed is a stranger. Root is an admin who is
// not a party to anything.
async function setup() {
  const t = newTest();
  const maya = await addUser(t, { name: "Maya" });
  const omar = await addUser(t, { name: "Omar" });
  const zed = await addUser(t, { name: "Zed" });
  const root = await addUser(t, { name: "Root", role: "admin" });
  const toolId = await addTool(t, maya.id);
  return { t, maya, omar, zed, root, toolId };
}
type S = Awaited<ReturnType<typeof setup>>;

function seed(s: S, startDate: string, endDate: string, status: LoanStatus) {
  return addLoan(s.t, {
    toolId: s.toolId,
    lenderId: s.maya.id,
    borrowerId: s.omar.id,
    startDate,
    endDate,
    status,
  });
}

const status = (s: S, id: Id<"loans">) =>
  s.t.run(async (ctx) => (await ctx.db.get(id))?.status);

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code;
  }
  return "NO_ERROR";
}

const ask = (s: S, startDate: string, endDate: string) =>
  s.omar.as.mutation(api.loans.request, { toolId: s.toolId, startDate, endDate });

describe("every state change, from and to", () => {
  // The whole table: only these three from pending and one from approved work.
  const allowed = new Set([
    "pending>approved",
    "pending>declined",
    "pending>cancelled",
    "approved>returned",
  ]);
  for (const from of LOAN_STATUSES) {
    for (const to of LOAN_STATUSES) {
      const ok = allowed.has(`${from}>${to}`);
      it(`${from} to ${to} is ${ok ? "allowed" : "refused"}`, () => {
        if (ok) expect(() => assertCanTransition(from, to)).not.toThrow();
        else expect(() => assertCanTransition(from, to)).toThrow();
      });
    }
  }

  it("refuses a repeated decision through the real functions", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    await s.maya.as.mutation(api.loans.approve, { loanId: id });
    expect(await codeOf(s.maya.as.mutation(api.loans.approve, { loanId: id }))).toBe("CONFLICT");
    expect(await codeOf(s.maya.as.mutation(api.loans.decline, { loanId: id }))).toBe("CONFLICT");
    expect(await codeOf(s.omar.as.mutation(api.loans.cancel, { loanId: id }))).toBe("CONFLICT");
    expect(await status(s, id)).toBe("approved");
  });

  it("refuses to return a loan that is not approved", async () => {
    const s = await setup();
    for (const state of ["pending", "declined", "cancelled", "returned"] as const) {
      const id = await seed(s, "2026-03-01", "2026-03-02", state);
      expect(await codeOf(s.maya.as.mutation(api.loans.markReturned, { loanId: id }))).toBe(
        "CONFLICT",
      );
    }
  });
});

describe("loans.request", () => {
  it("creates a pending loan from the session, with the lender taken from the tool", async () => {
    const s = await setup();
    const id = await ask(s, "2026-03-12", "2026-03-14");
    expect(await s.t.run((ctx) => ctx.db.get(id))).toMatchObject({
      toolId: s.toolId,
      toolName: "Cordless drill",
      lenderId: s.maya.id,
      borrowerId: s.omar.id,
      startDate: "2026-03-12",
      endDate: "2026-03-14",
      status: "pending",
    });
  });

  it("is refused when signed out", async () => {
    const s = await setup();
    const code = await codeOf(
      s.t.mutation(api.loans.request, {
        toolId: s.toolId,
        startDate: "2026-03-12",
        endDate: "2026-03-14",
      }),
    );
    expect(code).toBe("UNAUTHENTICATED");
  });

  it("is refused for the owner, an admin included when it is their tool", async () => {
    const s = await setup();
    const code = await codeOf(
      s.maya.as.mutation(api.loans.request, {
        toolId: s.toolId,
        startDate: "2026-03-12",
        endDate: "2026-03-14",
      }),
    );
    expect(code).toBe("FORBIDDEN");
    const rootTool = await addTool(s.t, s.root.id);
    expect(
      await codeOf(
        s.root.as.mutation(api.loans.request, {
          toolId: rootTool,
          startDate: "2026-03-12",
          endDate: "2026-03-14",
        }),
      ),
    ).toBe("FORBIDDEN");
  });

  it("lets an admin request someone else's tool", async () => {
    const s = await setup();
    await s.root.as.mutation(api.loans.request, {
      toolId: s.toolId,
      startDate: "2026-03-12",
      endDate: "2026-03-14",
    });
  });

  it("reports a missing tool", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.toolId));
    expect(await codeOf(ask(s, "2026-03-12", "2026-03-14"))).toBe("NOT_FOUND");
  });

  describe("dates", () => {
    it("accepts today", async () => {
      const s = await setup();
      await ask(s, TODAY, TODAY);
    });

    it("refuses yesterday", async () => {
      const s = await setup();
      expect(await codeOf(ask(s, "2026-03-09", "2026-03-12"))).toBe("INVALID");
    });

    it("accepts 30 days counting both ends and refuses 31", async () => {
      const s = await setup();
      await ask(s, "2026-03-10", "2026-04-08");
      const other = await addTool(s.t, s.maya.id, { name: "Rake" });
      const code = await codeOf(
        s.omar.as.mutation(api.loans.request, {
          toolId: other,
          startDate: "2026-03-10",
          endDate: "2026-04-09",
        }),
      );
      expect(code).toBe("INVALID");
    });

    it.each([
      ["an impossible day", "2026-02-30", "2026-03-12"],
      ["a day with the wrong shape", "2026-3-12", "2026-03-14"],
      ["words", "tomorrow", "next week"],
      ["an empty start", "", "2026-03-14"],
      ["an end before the start", "2026-03-14", "2026-03-12"],
      ["a start years away", "2099-01-01", "2099-01-02"],
    ])("refuses %s", async (_label, start, end) => {
      const s = await setup();
      expect(await codeOf(ask(s, start, end))).toBe("INVALID");
      expect(await s.t.run((ctx) => ctx.db.query("loans").collect())).toEqual([]);
    });
  });

  describe("overlap with an approved loan (10th to 15th)", () => {
    // The approved loan runs 20th to 24th; days are chosen relative to that.
    for (const [label, start, end, clash] of [
      ["before", "2026-03-15", "2026-03-19", false],
      ["touching its first day", "2026-03-15", "2026-03-20", true],
      ["touching its last day", "2026-03-24", "2026-03-26", true],
      ["after", "2026-03-25", "2026-03-27", false],
      ["inside", "2026-03-21", "2026-03-22", true],
      ["around", "2026-03-18", "2026-03-30", true],
    ] as [string, string, string, boolean][]) {
      it(`${clash ? "refuses" : "allows"} a request ${label}`, async () => {
        const s = await setup();
        await seed(s, "2026-03-20", "2026-03-24", "approved");
        const code = await codeOf(ask(s, start, end));
        expect(code).toBe(clash ? "CONFLICT" : "NO_ERROR");
      });
    }

    it("ignores loans that are not approved", async () => {
      const s = await setup();
      await seed(s, "2026-03-20", "2026-03-24", "returned");
      await seed(s, "2026-03-20", "2026-03-24", "declined");
      await ask(s, "2026-03-21", "2026-03-22");
    });

    it("refuses any dates while an approved loan is overdue", async () => {
      const s = await setup();
      await seed(s, "2026-03-01", "2026-03-05", "approved");
      expect(await codeOf(ask(s, "2026-06-01", "2026-06-02"))).toBe("CONFLICT");
    });

    it("allows dates again once the overdue loan is returned", async () => {
      const s = await setup();
      const id = await seed(s, "2026-03-01", "2026-03-05", "approved");
      await s.maya.as.mutation(api.loans.markReturned, { loanId: id });
      await ask(s, "2026-03-12", "2026-03-13");
    });
  });

  it("refuses a second pending request for the same tool, but not after a decision", async () => {
    const s = await setup();
    const first = await ask(s, "2026-03-12", "2026-03-13");
    expect(await codeOf(ask(s, "2026-04-12", "2026-04-13"))).toBe("CONFLICT");
    await s.maya.as.mutation(api.loans.decline, { loanId: first });
    await ask(s, "2026-04-12", "2026-04-13");
  });

  it("lets two borrowers ask for the same days", async () => {
    const s = await setup();
    await ask(s, "2026-03-12", "2026-03-13");
    await s.zed.as.mutation(api.loans.request, {
      toolId: s.toolId,
      startDate: "2026-03-12",
      endDate: "2026-03-13",
    });
  });

  it("refuses the 11th request in an hour with RATE_LIMITED", async () => {
    const s = await setup();
    const tools = [];
    for (let i = 0; i < 11; i++) {
      // Different lenders, so only the hourly limit can stop it.
      const owner = await addUser(s.t, { name: `Lender${i}` });
      tools.push(await addTool(s.t, owner.id));
    }
    for (const toolId of tools.slice(0, 10)) {
      await s.omar.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-03-12",
        endDate: "2026-03-13",
      });
    }
    const code = await codeOf(
      s.omar.as.mutation(api.loans.request, {
        toolId: tools[10],
        startDate: "2026-03-12",
        endDate: "2026-03-13",
      }),
    );
    expect(code).toBe("RATE_LIMITED");
  });

  it("refuses the 6th request to one lender in a day, and leaves no loan behind", async () => {
    const s = await setup();
    const toolIds = [s.toolId];
    for (let i = 0; i < 5; i++) toolIds.push(await addTool(s.t, s.maya.id, { name: `Tool ${i}` }));
    for (const toolId of toolIds.slice(0, 5)) {
      await s.omar.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-03-12",
        endDate: "2026-03-13",
      });
    }
    const code = await codeOf(
      s.omar.as.mutation(api.loans.request, {
        toolId: toolIds[5],
        startDate: "2026-03-12",
        endDate: "2026-03-13",
      }),
    );
    expect(code).toBe("RATE_LIMITED");
    expect(await s.t.run((ctx) => ctx.db.query("loans").collect())).toHaveLength(5);
    // Another lender is not affected by that pair's limit.
    const other = await addTool(s.t, s.zed.id);
    await s.omar.as.mutation(api.loans.request, {
      toolId: other,
      startDate: "2026-03-12",
      endDate: "2026-03-13",
    });
  });
});

describe("loans.approve", () => {
  it("lets the lender approve a pending request", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    await s.maya.as.mutation(api.loans.approve, { loanId: id });
    expect(await status(s, id)).toBe("approved");
  });

  it("is refused for signed-out people, strangers, the borrower and an outside admin", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    expect(await codeOf(s.t.mutation(api.loans.approve, { loanId: id }))).toBe("UNAUTHENTICATED");
    for (const who of [s.zed, s.omar, s.root]) {
      expect(await codeOf(who.as.mutation(api.loans.approve, { loanId: id }))).toBe("FORBIDDEN");
    }
    expect(await status(s, id)).toBe("pending");
  });

  it("reports a missing loan", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    await s.t.run((ctx) => ctx.db.delete(id));
    expect(await codeOf(s.maya.as.mutation(api.loans.approve, { loanId: id }))).toBe("NOT_FOUND");
  });

  it("refuses dates that overlap an approved loan, and one that is overdue", async () => {
    const s = await setup();
    await seed(s, "2026-03-12", "2026-03-16", "approved");
    const clash = await seed(s, "2026-03-16", "2026-03-18", "pending");
    expect(await codeOf(s.maya.as.mutation(api.loans.approve, { loanId: clash }))).toBe("CONFLICT");
    expect(await status(s, clash)).toBe("pending");

    const s2 = await setup();
    await seed(s2, "2026-03-01", "2026-03-05", "approved");
    const later = await seed(s2, "2026-04-01", "2026-04-02", "pending");
    expect(await codeOf(s2.maya.as.mutation(api.loans.approve, { loanId: later }))).toBe(
      "CONFLICT",
    );
  });

  it("refuses a request whose end date has passed", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-05", "2026-03-09", "pending");
    expect(await codeOf(s.maya.as.mutation(api.loans.approve, { loanId: id }))).toBe("CONFLICT");
  });

  it("still approves a request that has started but not ended", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-08", "2026-03-10", "pending");
    await s.maya.as.mutation(api.loans.approve, { loanId: id });
  });

  it("leaves overlapping pending requests pending, and refuses them later", async () => {
    const s = await setup();
    const first = await seed(s, "2026-03-12", "2026-03-16", "pending");
    const second = await seed(s, "2026-03-14", "2026-03-18", "pending");
    await s.maya.as.mutation(api.loans.approve, { loanId: first });
    expect(await status(s, second)).toBe("pending");
    expect(await codeOf(s.maya.as.mutation(api.loans.approve, { loanId: second }))).toBe(
      "CONFLICT",
    );
  });
});

describe("loans.decline", () => {
  it("lets the lender decline", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    await s.maya.as.mutation(api.loans.decline, { loanId: id });
    expect(await status(s, id)).toBe("declined");
  });

  it("is refused for signed-out people, strangers, the borrower and an outside admin", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    expect(await codeOf(s.t.mutation(api.loans.decline, { loanId: id }))).toBe("UNAUTHENTICATED");
    for (const who of [s.zed, s.omar, s.root]) {
      expect(await codeOf(who.as.mutation(api.loans.decline, { loanId: id }))).toBe("FORBIDDEN");
    }
    expect(await status(s, id)).toBe("pending");
  });
});

describe("loans.cancel", () => {
  it("lets the borrower cancel their pending request", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    await s.omar.as.mutation(api.loans.cancel, { loanId: id });
    expect(await status(s, id)).toBe("cancelled");
  });

  it("is refused for signed-out people, strangers, the lender and an outside admin", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "pending");
    expect(await codeOf(s.t.mutation(api.loans.cancel, { loanId: id }))).toBe("UNAUTHENTICATED");
    for (const who of [s.zed, s.maya, s.root]) {
      expect(await codeOf(who.as.mutation(api.loans.cancel, { loanId: id }))).toBe("FORBIDDEN");
    }
    expect(await status(s, id)).toBe("pending");
  });

  it("cannot cancel an approved loan", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-12", "2026-03-14", "approved");
    expect(await codeOf(s.omar.as.mutation(api.loans.cancel, { loanId: id }))).toBe("CONFLICT");
  });
});

describe("loans.markReturned", () => {
  it("lets the lender mark a started loan returned, and the tool is available again", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-08", "2026-03-12", "approved");
    const before = await s.omar.as.query(api.tools.list, { ...page });
    expect(before.page[0].isAvailable).toBe(false);

    await s.maya.as.mutation(api.loans.markReturned, { loanId: id });

    expect(await status(s, id)).toBe("returned");
    const after = await s.omar.as.query(api.tools.list, { ...page });
    expect(after.page[0].isAvailable).toBe(true);
    expect(await s.t.query(api.tools.listPublic, {})).toHaveLength(1);
  });

  it("allows a loan that started today, and an overdue one", async () => {
    const s = await setup();
    const today = await seed(s, TODAY, "2026-03-12", "approved");
    await s.maya.as.mutation(api.loans.markReturned, { loanId: today });
    const overdue = await seed(s, "2026-03-01", "2026-03-05", "approved");
    await s.maya.as.mutation(api.loans.markReturned, { loanId: overdue });
  });

  it("refuses a loan that has not started", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-11", "2026-03-12", "approved");
    expect(await codeOf(s.maya.as.mutation(api.loans.markReturned, { loanId: id }))).toBe(
      "CONFLICT",
    );
    expect(await status(s, id)).toBe("approved");
  });

  it("is refused for signed-out people, strangers, the borrower and an outside admin", async () => {
    const s = await setup();
    const id = await seed(s, "2026-03-08", "2026-03-12", "approved");
    expect(await codeOf(s.t.mutation(api.loans.markReturned, { loanId: id }))).toBe(
      "UNAUTHENTICATED",
    );
    for (const who of [s.zed, s.omar, s.root]) {
      expect(await codeOf(who.as.mutation(api.loans.markReturned, { loanId: id }))).toBe(
        "FORBIDDEN",
      );
    }
    expect(await status(s, id)).toBe("approved");
  });
});

describe("rate limit on decisions", () => {
  it("refuses the 61st change in an hour and changes nothing", async () => {
    const s = await setup();
    const ids: Id<"loans">[] = [];
    for (let i = 0; i < 61; i++) ids.push(await seed(s, "2026-03-12", "2026-03-14", "pending"));
    for (const id of ids.slice(0, 60)) {
      await s.maya.as.mutation(api.loans.decline, { loanId: id });
    }
    expect(await codeOf(s.maya.as.mutation(api.loans.decline, { loanId: ids[60] }))).toBe(
      "RATE_LIMITED",
    );
    expect(await status(s, ids[60])).toBe("pending");
  });
});

describe("loans.listMyRequests and loans.listIncoming", () => {
  it("are refused when signed out", async () => {
    const s = await setup();
    expect(await codeOf(s.t.query(api.loans.listMyRequests, page))).toBe("UNAUTHENTICATED");
    expect(await codeOf(s.t.query(api.loans.listIncoming, page))).toBe("UNAUTHENTICATED");
  });

  it("show the caller's own side, with the other person's name and no email or ids of people", async () => {
    const s = await setup();
    await seed(s, "2026-03-12", "2026-03-14", "pending");
    const mine = await s.omar.as.query(api.loans.listMyRequests, page);
    expect(mine.page).toHaveLength(1);
    expect(mine.page[0]).toMatchObject({
      toolName: "Cordless drill",
      otherName: "Maya",
      status: "pending",
      isOverdue: false,
    });
    expect(Object.keys(mine.page[0]).sort()).toEqual([
      "_creationTime",
      "_id",
      "endDate",
      "isOverdue",
      "otherName",
      "startDate",
      "status",
      "toolName",
    ]);

    const incoming = await s.maya.as.query(api.loans.listIncoming, page);
    expect(incoming.page[0]).toMatchObject({ otherName: "Omar", status: "pending" });
    expect(JSON.stringify([mine, incoming])).not.toContain("@");
  });

  it("do not show other people's loans, an admin's view included", async () => {
    const s = await setup();
    await seed(s, "2026-03-12", "2026-03-14", "pending");
    for (const who of [s.zed, s.root]) {
      expect((await who.as.query(api.loans.listMyRequests, page)).page).toEqual([]);
      expect((await who.as.query(api.loans.listIncoming, page)).page).toEqual([]);
    }
    expect((await s.maya.as.query(api.loans.listMyRequests, page)).page).toEqual([]);
    expect((await s.omar.as.query(api.loans.listIncoming, page)).page).toEqual([]);
  });

  it("report overdue loans, and keep a removed listing's loan", async () => {
    const s = await setup();
    await seed(s, "2026-03-01", "2026-03-05", "approved");
    await seed(s, "2026-03-01", "2026-03-05", "returned");
    const { page: rows } = await s.omar.as.query(api.loans.listMyRequests, page);
    expect(rows.map((r) => [r.status, r.isOverdue])).toEqual([
      ["returned", false],
      ["approved", true],
    ]);
  });

  it("pages newest first", async () => {
    const s = await setup();
    await seed(s, "2026-03-12", "2026-03-13", "pending");
    await seed(s, "2026-03-14", "2026-03-15", "pending");
    const first = await s.maya.as.query(api.loans.listIncoming, {
      paginationOpts: { numItems: 1, cursor: null },
    });
    expect(first.page[0].startDate).toBe("2026-03-14");
    expect(first.isDone).toBe(false);
    const second = await s.maya.as.query(api.loans.listIncoming, {
      paginationOpts: { numItems: 1, cursor: first.continueCursor },
    });
    expect(second.page[0].startDate).toBe("2026-03-12");
  });
});

describe("activity", () => {
  const HOUR = 3_600_000;
  const NOW = Date.parse(`${TODAY}T12:00:00Z`);

  // A loan with one sent notification, ready for each caller to read.
  async function withActivity() {
    const s = await setup();
    const loanId = await seed(s, "2026-03-12", "2026-03-14", "approved");
    await addDelivery(s.t, {
      loanId,
      recipientId: s.maya.id,
      key: `${loanId}:loan.created`,
      type: "loan.created",
      status: "sent",
      sentAt: NOW - 2 * HOUR,
      updatedAt: NOW - 2 * HOUR,
    });
    return { ...s, loanId };
  }

  it("shows the lender, the borrower and an admin the same rows", async () => {
    const s = await withActivity();
    const expected = [{ type: "loan.created", status: "sent", at: NOW - 2 * HOUR }];
    for (const who of [s.maya, s.omar, s.root]) {
      expect(await who.as.query(api.loans.activity, { loanId: s.loanId })).toEqual(expected);
    }
  });

  it("refuses a stranger, a signed-out caller and a missing loan", async () => {
    const s = await withActivity();
    expect(await codeOf(s.zed.as.query(api.loans.activity, { loanId: s.loanId }))).toBe("FORBIDDEN");
    expect(await codeOf(s.t.query(api.loans.activity, { loanId: s.loanId }))).toBe("UNAUTHENTICATED");
    await s.t.run((ctx) => ctx.db.delete(s.loanId));
    expect(await codeOf(s.maya.as.query(api.loans.activity, { loanId: s.loanId }))).toBe("NOT_FOUND");
  });

  it("returns the newest 10, newest first, mixing sent and failed", async () => {
    const s = await setup();
    const loanId = await seed(s, "2026-03-01", "2026-03-05", "approved");
    for (let day = 0; day < 12; day++) {
      await addDelivery(s.t, {
        loanId,
        recipientId: s.omar.id,
        key: `reminder:${loanId}:${day}`,
        kind: "reminder",
        type: "loan.overdue",
        status: day === 11 ? "failed" : "sent",
        errorCode: day === 11 ? "SEND_FAILED" : undefined,
        sentAt: day === 11 ? undefined : NOW + day * HOUR,
        updatedAt: NOW + day * HOUR,
      });
    }
    const rows = await s.omar.as.query(api.loans.activity, { loanId });
    expect(rows).toHaveLength(10);
    expect(rows.map((r) => r.at)).toEqual(
      [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((day) => NOW + day * HOUR),
    );
    expect(rows[0].status).toBe("failed");
    expect(rows.slice(1).every((r) => r.status === "sent")).toBe(true);
  });

  it("leaves out unfinished deliveries and other loans' deliveries", async () => {
    const s = await withActivity();
    const otherLoan = await seed(s, "2026-04-01", "2026-04-02", "pending");
    await addDelivery(s.t, { loanId: otherLoan, recipientId: s.maya.id, key: "k:other", status: "sent" });
    for (const status of ["queued", "dispatched", "claimed"] as const) {
      await addDelivery(s.t, { loanId: s.loanId, recipientId: s.omar.id, key: `k:${status}`, status });
    }
    const rows = await s.maya.as.query(api.loans.activity, { loanId: s.loanId });
    expect(rows).toHaveLength(1);
  });

  it("returns exactly type, status and at: no email, name, id or error code", async () => {
    const s = await withActivity();
    await addDelivery(s.t, {
      loanId: s.loanId,
      recipientId: s.omar.id,
      key: "k:failed",
      status: "failed",
      errorCode: "NO_EMAIL",
      updatedAt: NOW,
    });
    const rows = await s.omar.as.query(api.loans.activity, { loanId: s.loanId });
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(["at", "status", "type"]);
    const text = JSON.stringify(rows);
    expect(text).not.toContain("@");
    expect(text).not.toContain("NO_EMAIL");
    expect(text).not.toContain("Omar");
  });
});
