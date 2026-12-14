import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { MAX_BODY_BYTES, signedHeaders } from "./lib/signing";
import { addDelivery, addLoan, addTool, addUser, newTest } from "./test.setup";

const TODAY = "2026-03-10";
const SECRET = "n".repeat(40);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
  process.env.N8N_TO_CONVEX_SECRET = SECRET;
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.N8N_TO_CONVEX_SECRET;
});

async function setup() {
  const t = newTest();
  const maya = await addUser(t, { name: "Maya" });
  const omar = await addUser(t, { name: "Omar" });
  const toolId = await addTool(t, maya.id);
  const loanId = await addLoan(t, {
    toolId,
    lenderId: maya.id,
    borrowerId: omar.id,
    startDate: "2026-03-01",
    endDate: "2026-03-05",
    status: "approved",
  });
  return { t, maya, omar, toolId, loanId };
}
type S = Awaited<ReturnType<typeof setup>>;

// A message n8n has been told about (dispatched), ready to be claimed.
function dispatched(s: S) {
  return addDelivery(s.t, {
    loanId: s.loanId,
    recipientId: s.omar.id,
    key: `${s.loanId}:loan.approved`,
    status: "dispatched",
  });
}

type Options = {
  secret?: string;
  signPath?: string;
  nowSeconds?: number;
  rawBody?: string; // what is sent, when different from what was signed
  headers?: (headers: Record<string, string>) => Record<string, string>;
};

// A call the way n8n makes it: signed over the exact raw body.
async function call(s: S, path: string, body: unknown, options: Options = {}) {
  const signed = JSON.stringify(body);
  const headers = await signedHeaders({
    secret: options.secret ?? SECRET,
    path: options.signPath ?? path,
    rawBody: signed,
    nowSeconds: options.nowSeconds,
  });
  return s.t.fetch(path, {
    method: "POST",
    headers: options.headers ? options.headers(headers) : headers,
    body: options.rawBody ?? signed,
  });
}

// The whole database, so "nothing changed" can be checked in one comparison.
async function snapshot(s: S) {
  return s.t.run(async (ctx) => ({
    deliveries: await ctx.db.query("deliveries").collect(),
    failures: await ctx.db.query("automationFailures").collect(),
    loans: await ctx.db.query("loans").collect(),
    users: await ctx.db.query("users").collect(),
  }));
}

const ENDPOINTS: Array<{ path: string; body: (s: S) => unknown }> = [
  { path: "/n8n/loans/overdue", body: () => ({}) },
  { path: "/n8n/notifications/claim", body: (s) => ({ eventId: `${s.loanId}:loan.approved`, claimId: "run-a" }) },
  {
    path: "/n8n/reminders/claim",
    body: (s) => ({ loanId: s.loanId, date: TODAY, claimId: "run-a" }),
  },
  {
    path: "/n8n/deliveries/result",
    body: (s) => ({ eventId: `${s.loanId}:loan.approved`, claimId: "run-a", status: "sent" }),
  },
  {
    path: "/n8n/failures",
    body: (s) => ({
      workflow: "LendLoop: request notification",
      executionId: "7",
      errorCode: "WORKFLOW_ERROR",
      eventId: `${s.loanId}:loan.approved`,
    }),
  },
];

describe("signature checks, on every endpoint", () => {
  for (const { path, body } of ENDPOINTS) {
    describe(path, () => {
      const now = () => Math.floor(Date.now() / 1000);

      const refusals: Array<[string, (s: S) => Promise<Options>]> = [
        ["the wrong secret", async () => ({ secret: "w".repeat(40) })],
        ["a signature made for another path", async () => ({ signPath: "/loan-events" })],
        ["a body changed after signing", async (s) => ({ rawBody: JSON.stringify({ ...(body(s) as object), extra: 1 }) })],
        ["a timestamp 301 seconds old", async () => ({ nowSeconds: now() - 301 })],
        ["a timestamp 301 seconds ahead", async () => ({ nowSeconds: now() + 301 })],
        ["a missing signature", async () => ({ headers: (h) => ({ "Content-Type": h["Content-Type"], "X-LendLoop-Timestamp": h["X-LendLoop-Timestamp"] }) })],
        ["a missing timestamp", async () => ({ headers: (h) => ({ "Content-Type": h["Content-Type"], "X-LendLoop-Signature": h["X-LendLoop-Signature"] }) })],
        ["a signature without v1=", async () => ({ headers: (h) => ({ ...h, "X-LendLoop-Signature": h["X-LendLoop-Signature"].slice(3) }) })],
        ["no headers at all", async () => ({ headers: () => ({ "Content-Type": "application/json" }) })],
      ];

      for (const [name, options] of refusals) {
        it(`answers 401 with an empty body for ${name}, and changes nothing`, async () => {
          const s = await setup();
          await dispatched(s);
          const before = await snapshot(s);
          const response = await call(s, path, body(s), await options(s));
          expect(response.status).toBe(401);
          expect(await response.text()).toBe("");
          expect(await snapshot(s)).toEqual(before);
        });
      }

      it("answers 401 when the secret is not set, or is under 32 characters", async () => {
        const s = await setup();
        await dispatched(s);
        const before = await snapshot(s);
        delete process.env.N8N_TO_CONVEX_SECRET;
        expect((await call(s, path, body(s))).status).toBe(401);
        process.env.N8N_TO_CONVEX_SECRET = "short";
        expect((await call(s, path, body(s), { secret: "short" })).status).toBe(401);
        expect(await snapshot(s)).toEqual(before);
      });

      it("checks the signature before the body: a bad signature on a bad body is 401, not 400", async () => {
        const s = await setup();
        const response = await call(s, path, "not an object", { secret: "w".repeat(40) });
        expect(response.status).toBe(401);
      });

      it("accepts a timestamp at the edge of the window", async () => {
        const s = await setup();
        await dispatched(s);
        const response = await call(s, path, body(s), { nowSeconds: now() - 299 });
        expect([200, 409]).toContain(response.status); // past the signature check
      });

      it("answers 413 for a body over 10 KB, before looking at the signature", async () => {
        const s = await setup();
        const big = "x".repeat(MAX_BODY_BYTES + 1);
        const signed = await call(s, path, { padding: big });
        expect(signed.status).toBe(413);
        const unsigned = await s.t.fetch(path, { method: "POST", body: JSON.stringify({ padding: big }) });
        expect(unsigned.status).toBe(413);
      });

      it("refuses a GET", async () => {
        const s = await setup();
        const response = await s.t.fetch(path, { method: "GET" });
        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(response.status).not.toBe(401);
      });
    });
  }
});

describe("bodies are checked strictly (400)", () => {
  const bad: Array<[string, string, unknown]> = [
    ["overdue with a key", "/n8n/loans/overdue", { extra: 1 }],
    ["overdue with an array", "/n8n/loans/overdue", []],
    ["notification claim without claimId", "/n8n/notifications/claim", { eventId: "a" }],
    ["notification claim with an extra key", "/n8n/notifications/claim", { eventId: "a", claimId: "b", x: 1 }],
    ["notification claim with a number", "/n8n/notifications/claim", { eventId: 1, claimId: "b" }],
    ["notification claim with spaces in the id", "/n8n/notifications/claim", { eventId: "a b", claimId: "b" }],
    ["notification claim with an empty id", "/n8n/notifications/claim", { eventId: "", claimId: "b" }],
    ["reminder claim with a bad date", "/n8n/reminders/claim", { loanId: "a", date: "10/03/2026", claimId: "b" }],
    ["reminder claim without a date", "/n8n/reminders/claim", { loanId: "a", claimId: "b" }],
    ["result with an unknown status", "/n8n/deliveries/result", { eventId: "a", claimId: "b", status: "done" }],
    ["result with free text as the code", "/n8n/deliveries/result", { eventId: "a", claimId: "b", status: "failed", errorCode: "Smtp said no to maya@example.com" }],
    ["result sent with an error code", "/n8n/deliveries/result", { eventId: "a", claimId: "b", status: "sent", errorCode: "SEND_FAILED" }],
    ["failure with free text as the code", "/n8n/failures", { workflow: "w", executionId: "1", errorCode: "boom: maya@example.com" }],
    ["failure with a message", "/n8n/failures", { workflow: "w", executionId: "1", errorCode: "WORKFLOW_ERROR", message: "x" }],
    ["failure with an email in the workflow name", "/n8n/failures", { workflow: "maya@example.com", executionId: "1", errorCode: "WORKFLOW_ERROR" }],
    ["failure with an object as the id", "/n8n/failures", { workflow: "w", executionId: { a: 1 }, errorCode: "WORKFLOW_ERROR" }],
  ];

  for (const [name, path, body] of bad) {
    it(`refuses ${name} with 400 and changes nothing`, async () => {
      const s = await setup();
      await dispatched(s);
      const before = await snapshot(s);
      const response = await call(s, path, body);
      expect(response.status).toBe(400);
      expect(await snapshot(s)).toEqual(before);
    });
  }

  it("refuses a body that is not JSON, signed correctly, with 400", async () => {
    const s = await setup();
    const raw = "{not json";
    const headers = await signedHeaders({ secret: SECRET, path: "/n8n/failures", rawBody: raw });
    const response = await s.t.fetch("/n8n/failures", { method: "POST", headers, body: raw });
    expect(response.status).toBe(400);
  });
});

describe("what each endpoint does", () => {
  it("/n8n/loans/overdue lists the overdue loans with the borrower's email", async () => {
    const s = await setup();
    const response = await call(s, "/n8n/loans/overdue", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      date: TODAY,
      truncated: false,
      loans: [
        {
          loanId: s.loanId,
          toolName: "Cordless drill",
          endDate: "2026-03-05",
          daysOverdue: 5,
          borrower: { name: "Omar", email: "omar@example.com" },
        },
      ],
    });
  });

  it("/n8n/notifications/claim lets one run win", async () => {
    const s = await setup();
    await dispatched(s);
    const eventId = `${s.loanId}:loan.approved`;
    const first = await call(s, "/n8n/notifications/claim", { eventId, claimId: "run-a" });
    expect(await first.json()).toEqual({ claimed: true });
    const second = await call(s, "/n8n/notifications/claim", { eventId, claimId: "run-b" });
    expect(await second.json()).toEqual({ claimed: false });
  });

  it("/n8n/reminders/claim creates the delivery and answers with its event id", async () => {
    const s = await setup();
    const response = await call(s, "/n8n/reminders/claim", { loanId: s.loanId, date: TODAY, claimId: "run-a" });
    expect(await response.json()).toEqual({ claimed: true, eventId: `reminder:${s.loanId}:${TODAY}` });
    expect((await snapshot(s)).deliveries).toHaveLength(1);
  });

  it("/n8n/reminders/claim refuses another date", async () => {
    const s = await setup();
    const response = await call(s, "/n8n/reminders/claim", { loanId: s.loanId, date: "2026-03-09", claimId: "run-a" });
    expect((await response.json()).claimed).toBe(false);
    expect((await snapshot(s)).deliveries).toEqual([]);
  });

  it("/n8n/deliveries/result marks sent, and answers 409 for a report from the wrong claim", async () => {
    const s = await setup();
    await dispatched(s);
    const eventId = `${s.loanId}:loan.approved`;
    await call(s, "/n8n/notifications/claim", { eventId, claimId: "run-a" });
    const wrong = await call(s, "/n8n/deliveries/result", { eventId, claimId: "run-b", status: "sent" });
    expect(wrong.status).toBe(409);
    expect((await snapshot(s)).deliveries[0].status).toBe("claimed");
    const right = await call(s, "/n8n/deliveries/result", { eventId, claimId: "run-a", status: "sent" });
    expect(right.status).toBe(200);
    expect(await right.json()).toEqual({ ok: true });
    expect((await snapshot(s)).deliveries[0].status).toBe("sent");
  });

  it("/n8n/failures stores the failure and fails the delivery it names", async () => {
    const s = await setup();
    await dispatched(s);
    const eventId = `${s.loanId}:loan.approved`;
    await call(s, "/n8n/notifications/claim", { eventId, claimId: "run-a" });
    const response = await call(s, "/n8n/failures", {
      workflow: "LendLoop: request notification",
      executionId: "12",
      errorCode: "SEND_FAILED",
      eventId,
    });
    expect(await response.json()).toEqual({ ok: true });
    const after = await snapshot(s);
    expect(after.failures).toHaveLength(1);
    expect(after.failures[0]).toMatchObject({ executionId: "12", errorCode: "SEND_FAILED" });
    expect(after.deliveries[0]).toMatchObject({ status: "failed", errorCode: "SEND_FAILED" });
  });
});

describe("repeating a call leaves the same data", () => {
  for (const { path, body } of ENDPOINTS) {
    it(`${path} twice gives the same answer and the same rows`, async () => {
      const s = await setup();
      await dispatched(s);
      const claimFirst = path === "/n8n/deliveries/result";
      if (claimFirst) {
        await call(s, "/n8n/notifications/claim", { eventId: `${s.loanId}:loan.approved`, claimId: "run-a" });
      }
      const first = await call(s, path, body(s));
      const afterFirst = await snapshot(s);
      const second = await call(s, path, body(s));
      expect(second.status).toBe(first.status);
      expect(await second.json()).toEqual(await first.json());
      const afterSecond = await snapshot(s);
      // Only the update time of a repeated claim may differ, never the rows.
      expect(afterSecond.deliveries.map((d) => ({ ...d, updatedAt: 0, claimedUntil: 0 }))).toEqual(
        afterFirst.deliveries.map((d) => ({ ...d, updatedAt: 0, claimedUntil: 0 })),
      );
      expect(afterSecond.failures).toEqual(afterFirst.failures);
      expect(afterSecond.loans).toEqual(afterFirst.loans);
    });
  }

  it("a whole reminder round, run twice, sends one reminder per loan", async () => {
    const s = await setup();
    const second = await addLoan(s.t, {
      toolId: s.toolId,
      lenderId: s.maya.id,
      borrowerId: s.omar.id,
      startDate: "2026-03-02",
      endDate: "2026-03-06",
      status: "approved",
    });
    const sent: string[] = [];
    // What the n8n workflow does, run by hand.
    async function round(claimId: string) {
      const overdue = await (await call(s, "/n8n/loans/overdue", {})).json();
      for (const loan of overdue.loans as Array<{ loanId: string }>) {
        const claim = await (await call(s, "/n8n/reminders/claim", { loanId: loan.loanId, date: TODAY, claimId })).json();
        if (!claim.claimed) continue;
        sent.push(loan.loanId);
        await call(s, "/n8n/deliveries/result", { eventId: claim.eventId, claimId, status: "sent" });
      }
    }
    await round("run-1");
    await round("run-2");
    expect(sent.sort()).toEqual([s.loanId, second].sort());
    expect((await snapshot(s)).deliveries).toHaveLength(2);
    expect((await (await call(s, "/n8n/loans/overdue", {})).json()).loans).toEqual([]);
  });

  it("the app's own mutations are unaffected by the endpoint secret", async () => {
    const s = await setup();
    const rows = await s.maya.as.query(api.loans.listIncoming, { paginationOpts: { numItems: 5, cursor: null } });
    expect(rows.page).toHaveLength(1);
  });
});
