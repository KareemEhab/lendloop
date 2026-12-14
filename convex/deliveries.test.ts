import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  CLAIM_LEASE_MS,
  DISPATCH_RETRY_DELAYS_MS,
  QUEUED_STUCK_AFTER_MS,
  STUCK_AFTER_MS,
} from "./lib/deliveries";
import { verifySignature } from "./lib/signing";
import { addDelivery, addLoan, addTool, addUser, newTest } from "./test.setup";

const NOW = new Date("2026-03-10T12:00:00Z");
const TODAY = "2026-03-10";
const SECRET = "a".repeat(40);
const URL = "https://n8n.example.test/webhook/loan-events";
const MINUTE = 60_000;

// Fake timers for everything here, so a scheduled dispatch runs only when a
// test says so, and retries can be followed without waiting.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  process.env.N8N_WEBHOOK_URL = URL;
  process.env.CONVEX_TO_N8N_SECRET = SECRET;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.N8N_WEBHOOK_URL;
  delete process.env.CONVEX_TO_N8N_SECRET;
});

async function setup() {
  const t = newTest();
  const maya = await addUser(t, { name: "Maya" });
  const omar = await addUser(t, { name: "Omar" });
  const root = await addUser(t, { name: "Root", role: "admin" });
  const toolId = await addTool(t, maya.id);
  return { t, maya, omar, root, toolId };
}
type S = Awaited<ReturnType<typeof setup>>;

// A loan made the normal way, so its delivery comes from the real code path.
function requestLoan(s: S) {
  return s.omar.as.mutation(api.loans.request, {
    toolId: s.toolId,
    startDate: TODAY,
    endDate: "2026-03-12",
  });
}

const allDeliveries = (s: S) => s.t.run((ctx) => ctx.db.query("deliveries").collect());
const deliveryOf = (s: S, id: Id<"deliveries">) => s.t.run((ctx) => ctx.db.get(id));

async function onlyDelivery(s: S) {
  const rows = await allDeliveries(s);
  expect(rows).toHaveLength(1);
  return rows[0];
}

// An approved loan that ended before today.
function overdueLoan(s: S, end = "2026-03-05") {
  return addLoan(s.t, {
    toolId: s.toolId,
    lenderId: s.maya.id,
    borrowerId: s.omar.id,
    startDate: "2026-03-01",
    endDate: end,
    status: "approved",
  });
}

const respond = (status: number) => new Response(null, { status });

function stubFetch(handler: () => Promise<Response> = async () => respond(200)) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const dispatch = (s: S, deliveryId: Id<"deliveries">) =>
  s.t.action(internal.deliveries.dispatch, { deliveryId });

const dispatchJobs = async (s: S) =>
  (await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((job) =>
    job.name.endsWith("deliveries:dispatch"),
  );

// The next attempt that is waiting in the scheduler, as milliseconds from now.
async function nextRetryIn(s: S): Promise<number | null> {
  const waiting = (await dispatchJobs(s))
    .filter((job) => job.state.kind === "pending")
    .map((job) => job.scheduledTime - Date.now());
  return waiting.length === 0 ? null : Math.max(...waiting);
}

describe("one delivery for each state change", () => {
  it("queues a message for the lender when a request is created", async () => {
    const s = await setup();
    const loanId = await requestLoan(s);
    const row = await onlyDelivery(s);
    expect(row).toMatchObject({
      key: `${loanId}:loan.created`,
      kind: "notification",
      type: "loan.created",
      loanId,
      recipientId: s.maya.id,
      status: "queued",
      dispatchAttempts: 0,
    });
  });

  it("tells the borrower about approve, decline and return, and the lender about a cancel", async () => {
    const s = await setup();
    const approved = await requestLoan(s);
    await s.maya.as.mutation(api.loans.approve, { loanId: approved });
    await s.maya.as.mutation(api.loans.markReturned, { loanId: approved });

    const declined = await requestLoan(s);
    await s.maya.as.mutation(api.loans.decline, { loanId: declined });

    const cancelled = await requestLoan(s);
    await s.omar.as.mutation(api.loans.cancel, { loanId: cancelled });

    const byKey = new Map((await allDeliveries(s)).map((row) => [row.key, row]));
    // 3 created, approved, returned, declined, cancelled
    expect(byKey.size).toBe(7);
    for (const loanId of [approved, declined, cancelled]) {
      expect(byKey.get(`${loanId}:loan.created`)?.recipientId).toBe(s.maya.id);
    }
    expect(byKey.get(`${approved}:loan.approved`)?.recipientId).toBe(s.omar.id);
    expect(byKey.get(`${approved}:loan.returned`)?.recipientId).toBe(s.omar.id);
    expect(byKey.get(`${declined}:loan.declined`)?.recipientId).toBe(s.omar.id);
    expect(byKey.get(`${cancelled}:loan.cancelled`)?.recipientId).toBe(s.maya.id);
    for (const row of byKey.values()) expect(row.status).toBe("queued");
  });

  it("tells the borrower when the listing is removed, by the owner or by an admin", async () => {
    const s = await setup();
    const first = await requestLoan(s);
    await s.maya.as.mutation(api.tools.remove, { toolId: s.toolId });
    const secondTool = await addTool(s.t, s.maya.id, { name: "Saw" });
    const second = await s.omar.as.mutation(api.loans.request, {
      toolId: secondTool,
      startDate: TODAY,
      endDate: TODAY,
    });
    await s.root.as.mutation(api.admin.removeListing, { toolId: secondTool });

    const cancelled = (await allDeliveries(s)).filter((row) => row.type === "loan.cancelled");
    expect(cancelled.map((row) => [row.key, row.recipientId]).sort()).toEqual(
      [
        [`${first}:loan.cancelled`, s.omar.id],
        [`${second}:loan.cancelled`, s.omar.id],
      ].sort(),
    );
  });

  it("schedules the dispatch in the same mutation", async () => {
    const s = await setup();
    await requestLoan(s);
    expect(await dispatchJobs(s)).toHaveLength(1);
  });

  it("creates nothing when the change is refused", async () => {
    const s = await setup();
    const loanId = await requestLoan(s);
    await s.maya.as.mutation(api.loans.approve, { loanId });
    await expect(s.maya.as.mutation(api.loans.approve, { loanId })).rejects.toThrow();
    await expect(s.omar.as.mutation(api.loans.markReturned, { loanId })).rejects.toThrow();
    expect(await allDeliveries(s)).toHaveLength(2);
  });

  it("holds no email or name", async () => {
    const s = await setup();
    await requestLoan(s);
    expect(JSON.stringify(await allDeliveries(s))).not.toMatch(/@|Maya|Omar/);
  });
});

describe("dispatch", () => {
  it("sends a signed body with exactly the listed keys, and marks the delivery dispatched", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    const fetchMock = stubFetch();

    await dispatch(s, row._id);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(URL);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    const body = String(init.body);
    expect(JSON.parse(body)).toEqual({
      eventId: row.key,
      type: "loan.created",
      toolName: "Cordless drill",
      startDate: TODAY,
      endDate: "2026-03-12",
      recipient: { name: "Maya", email: "maya@example.com" },
    });
    expect(Object.keys(JSON.parse(body)).sort()).toEqual([
      "endDate",
      "eventId",
      "recipient",
      "startDate",
      "toolName",
      "type",
    ]);
    const headers = init.headers as Record<string, string>;
    const check = (path: string) =>
      verifySignature({
        secret: SECRET,
        path,
        rawBody: body,
        timestampHeader: headers["X-LendLoop-Timestamp"],
        signatureHeader: headers["X-LendLoop-Signature"],
      });
    expect(await check("/loan-events")).toBe(true);
    // The signature belongs to the webhook path only.
    expect(await check("/n8n/failures")).toBe(false);

    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "dispatched", dispatchAttempts: 1 });
  });

  it("does nothing for a delivery that is not queued", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    await s.t.run((ctx) => ctx.db.patch(row._id, { status: "sent" }));
    const fetchMock = stubFetch();
    await dispatch(s, row._id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await deliveryOf(s, row._id))?.status).toBe("sent");
  });

  it("follows the retry schedule: 10 seconds, 1 minute, 5 minutes, 30 minutes, then failed", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    const fetchMock = stubFetch(async () => respond(503));

    const waits: Array<number | null> = [];
    for (let attempt = 1; attempt <= 5; attempt++) {
      await dispatch(s, row._id);
      const after = await deliveryOf(s, row._id);
      expect(after?.dispatchAttempts).toBe(attempt);
      if (attempt < 5) {
        expect(after?.status).toBe("queued");
        const wait = await nextRetryIn(s);
        waits.push(wait);
        vi.setSystemTime(Date.now() + (wait ?? 0));
      }
    }
    // The scheduler may add a millisecond of its own.
    expect(waits).toHaveLength(4);
    waits.forEach((wait, i) => {
      expect(wait).toBeGreaterThanOrEqual(DISPATCH_RETRY_DELAYS_MS[i]);
      expect(wait).toBeLessThan(DISPATCH_RETRY_DELAYS_MS[i] + 50);
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "UNREACHABLE" });
  });

  it("runs all five attempts on its own when the timers advance, then stops", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    const fetchMock = stubFetch(async () => respond(500));

    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", dispatchAttempts: 5 });
  });

  it("succeeds on a later attempt and stops retrying", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    const answers = [429, 502, 204];
    const fetchMock = stubFetch(async () => respond(answers.shift() ?? 200));

    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "dispatched", dispatchAttempts: 3 });
  });

  it("retries a network error and records UNREACHABLE", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    stubFetch(async () => {
      throw new TypeError("fetch failed");
    });
    await dispatch(s, row._id);
    expect(await deliveryOf(s, row._id)).toMatchObject({
      status: "queued",
      errorCode: "UNREACHABLE",
      dispatchAttempts: 1,
    });
    expect(await nextRetryIn(s)).toBeGreaterThanOrEqual(10_000);
    expect(await nextRetryIn(s)).toBeLessThan(10_050);
  });

  it("gives up on a request after 10 seconds and records TIMED_OUT", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const abort = () => {
            const aborted = new Error("aborted");
            aborted.name = "AbortError";
            reject(aborted);
          };
          if (init.signal?.aborted) abort();
          else init.signal?.addEventListener("abort", abort);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "TIMED_OUT" });
  });

  for (const status of [400, 401, 403, 404, 413]) {
    it(`fails at once on ${status}, with no retry`, async () => {
      const s = await setup();
      await requestLoan(s);
      const row = await onlyDelivery(s);
      const fetchMock = stubFetch(async () => respond(status));
      await dispatch(s, row._id);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await deliveryOf(s, row._id)).toMatchObject({
        status: "failed",
        errorCode: "REJECTED",
        dispatchAttempts: 1,
      });
      // Only the job made with the change itself exists: no retry was scheduled.
      expect(await dispatchJobs(s)).toHaveLength(1);
    });
  }

  it("treats a redirect as a failure instead of following it", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    stubFetch(async () => respond(302));
    await dispatch(s, row._id);
    expect((await deliveryOf(s, row._id))?.status).toBe("failed");
  });

  it("fails visibly with UNREACHABLE when the webhook address is missing, and the action still worked", async () => {
    const s = await setup();
    delete process.env.N8N_WEBHOOK_URL;
    const loanId = await requestLoan(s);
    const row = await onlyDelivery(s);
    const fetchMock = stubFetch();
    await dispatch(s, row._id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "UNREACHABLE" });
    expect((await s.t.run((ctx) => ctx.db.get(loanId)))?.status).toBe("pending");
  });

  it("fails visibly with UNREACHABLE when the secret is missing or too short", async () => {
    for (const secret of [undefined, "short"]) {
      const s = await setup();
      if (secret === undefined) delete process.env.CONVEX_TO_N8N_SECRET;
      else process.env.CONVEX_TO_N8N_SECRET = secret;
      await requestLoan(s);
      const row = await onlyDelivery(s);
      const fetchMock = stubFetch();
      await dispatch(s, row._id);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "UNREACHABLE" });
    }
  });

  it("refuses a webhook address that is not http or https", async () => {
    const s = await setup();
    process.env.N8N_WEBHOOK_URL = "file:///etc/passwd";
    await requestLoan(s);
    const row = await onlyDelivery(s);
    const fetchMock = stubFetch();
    await dispatch(s, row._id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await deliveryOf(s, row._id))?.errorCode).toBe("UNREACHABLE");
  });

  it("reports NO_EMAIL for a recipient without an email, and sends nothing", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    await s.t.run((ctx) => ctx.db.patch(s.maya.id, { email: undefined }));
    const fetchMock = stubFetch();
    await dispatch(s, row._id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "NO_EMAIL" });
  });

  it("does not go back to queued when n8n has already claimed the delivery", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    await s.t.mutation(internal.deliveries.begin, { deliveryId: row._id });
    await s.t.mutation(internal.deliveries.claimNotification, { eventId: row.key, claimId: "c1" });
    await s.t.mutation(internal.deliveries.recordOutcome, {
      deliveryId: row._id,
      outcome: { kind: "dispatched" },
    });
    expect((await deliveryOf(s, row._id))?.status).toBe("claimed");
  });
});

describe("notification claims", () => {
  async function queued(s: S) {
    await requestLoan(s);
    return onlyDelivery(s);
  }
  const claim = (s: S, eventId: string, claimId: string) =>
    s.t.mutation(internal.deliveries.claimNotification, { eventId, claimId });

  it("lets one of two claims win, and the same claim again succeeds", async () => {
    const s = await setup();
    const row = await queued(s);
    expect(await claim(s, row.key, "run-a")).toEqual({ claimed: true });
    expect(await claim(s, row.key, "run-b")).toEqual({ claimed: false });
    expect(await claim(s, row.key, "run-a")).toEqual({ claimed: true });
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "claimed", claimId: "run-a" });
  });

  it("lets two claims at the same moment produce one winner", async () => {
    const s = await setup();
    const row = await queued(s);
    const results = await Promise.all([claim(s, row.key, "run-a"), claim(s, row.key, "run-b")]);
    expect(results.filter((r) => r.claimed)).toHaveLength(1);
  });

  it("lets another run claim once the lease has run out", async () => {
    const s = await setup();
    const row = await queued(s);
    await claim(s, row.key, "run-a");
    vi.setSystemTime(Date.now() + CLAIM_LEASE_MS - 1);
    expect(await claim(s, row.key, "run-b")).toEqual({ claimed: false });
    vi.setSystemTime(Date.now() + 2);
    expect(await claim(s, row.key, "run-b")).toEqual({ claimed: true });
  });

  it("refuses every claim after sent", async () => {
    const s = await setup();
    const row = await queued(s);
    await claim(s, row.key, "run-a");
    await s.t.mutation(internal.deliveries.reportResult, {
      eventId: row.key,
      claimId: "run-a",
      status: "sent",
    });
    expect(await claim(s, row.key, "run-a")).toEqual({ claimed: false });
    expect(await claim(s, row.key, "run-b")).toEqual({ claimed: false });
    expect((await deliveryOf(s, row._id))?.status).toBe("sent");
  });

  it("lets a failed notification be claimed again", async () => {
    const s = await setup();
    const row = await queued(s);
    await s.t.run((ctx) => ctx.db.patch(row._id, { status: "failed", errorCode: "UNREACHABLE" }));
    expect(await claim(s, row.key, "run-a")).toEqual({ claimed: true });
    const after = await deliveryOf(s, row._id);
    expect(after?.status).toBe("claimed");
    expect(after?.errorCode).toBeUndefined();
  });

  it("refuses an unknown event and a reminder's key", async () => {
    const s = await setup();
    expect(await claim(s, "nope:loan.created", "run-a")).toEqual({ claimed: false });
    const loanId = await overdueLoan(s);
    const reminder = await s.t.mutation(internal.deliveries.claimReminder, {
      loanId,
      date: TODAY,
      claimId: "run-a",
    });
    expect(await claim(s, reminder.eventId, "run-a")).toEqual({ claimed: false });
  });
});

describe("reportResult", () => {
  async function claimed(s: S, claimId = "run-a") {
    await requestLoan(s);
    const row = await onlyDelivery(s);
    await s.t.mutation(internal.deliveries.claimNotification, { eventId: row.key, claimId });
    return row;
  }
  const report = (
    s: S,
    eventId: string,
    claimId: string,
    status: "sent" | "failed",
    errorCode?: "SEND_FAILED" | "NO_EMAIL",
  ) => s.t.mutation(internal.deliveries.reportResult, { eventId, claimId, status, errorCode });

  it("marks sent, and reporting sent twice changes nothing", async () => {
    const s = await setup();
    const row = await claimed(s);
    expect(await report(s, row.key, "run-a", "sent")).toEqual({ ok: true });
    const first = await deliveryOf(s, row._id);
    expect(first?.status).toBe("sent");
    expect(first).not.toHaveProperty("errorCode");
    vi.setSystemTime(Date.now() + MINUTE);
    expect(await report(s, row.key, "run-a", "sent")).toEqual({ ok: true });
    expect(await deliveryOf(s, row._id)).toEqual(first);
  });

  it("accepts a report only from the current claim", async () => {
    const s = await setup();
    const row = await claimed(s);
    expect(await report(s, row.key, "someone-else", "sent")).toEqual({ ok: false });
    expect(await report(s, "unknown", "run-a", "sent")).toEqual({ ok: false });
    expect((await deliveryOf(s, row._id))?.status).toBe("claimed");
  });

  it("records failed with its code, and SEND_FAILED by default", async () => {
    const s = await setup();
    const row = await claimed(s);
    await report(s, row.key, "run-a", "failed", "NO_EMAIL");
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "NO_EMAIL" });
    const other = await setup();
    const second = await claimed(other);
    await report(other, second.key, "run-a", "failed");
    expect((await deliveryOf(other, second._id))?.errorCode).toBe("SEND_FAILED");
  });

  it("never lets failed replace sent", async () => {
    const s = await setup();
    const row = await claimed(s);
    await report(s, row.key, "run-a", "sent");
    expect(await report(s, row.key, "run-a", "failed", "SEND_FAILED")).toEqual({ ok: true });
    const done = await deliveryOf(s, row._id);
    expect(done?.status).toBe("sent");
    expect(done).not.toHaveProperty("errorCode");
  });

  it("lets a late sent from the same claim replace failed", async () => {
    const s = await setup();
    const row = await claimed(s);
    await report(s, row.key, "run-a", "failed", "SEND_FAILED");
    expect((await deliveryOf(s, row._id))?.status).toBe("failed");
    expect(await report(s, row.key, "run-a", "sent")).toEqual({ ok: true });
    const done = await deliveryOf(s, row._id);
    expect(done?.status).toBe("sent");
    expect(done).not.toHaveProperty("errorCode");
    expect((await deliveryOf(s, row._id))?.sentAt).toBeTypeOf("number");
  });

  it("does not let a sent from another claim replace failed", async () => {
    const s = await setup();
    const row = await claimed(s);
    await report(s, row.key, "run-a", "failed", "SEND_FAILED");
    expect(await report(s, row.key, "run-b", "sent")).toEqual({ ok: false });
    expect((await deliveryOf(s, row._id))?.status).toBe("failed");
  });

  it("reporting failed twice is fine and keeps the first code", async () => {
    const s = await setup();
    const row = await claimed(s);
    await report(s, row.key, "run-a", "failed", "NO_EMAIL");
    expect(await report(s, row.key, "run-a", "failed", "SEND_FAILED")).toEqual({ ok: true });
    expect((await deliveryOf(s, row._id))?.errorCode).toBe("NO_EMAIL");
  });

  it("refuses a report once the sweep has sent the delivery again (claim cleared)", async () => {
    const s = await setup();
    const row = await claimed(s);
    vi.setSystemTime(Date.now() + STUCK_AFTER_MS + MINUTE);
    await s.t.mutation(internal.deliveries.sweepStuck, {});
    expect((await deliveryOf(s, row._id))?.status).toBe("queued");
    expect(await report(s, row.key, "run-a", "sent")).toEqual({ ok: false });
  });
});

describe("reminders", () => {
  const claimReminder = (s: S, loanId: string, claimId: string, date = TODAY) =>
    s.t.mutation(internal.deliveries.claimReminder, { loanId, date, claimId });

  it("creates the row on the first claim, and the same claim again changes nothing", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    expect(await claimReminder(s, loanId, "run-a")).toEqual({
      claimed: true,
      eventId: `reminder:${loanId}:${TODAY}`,
    });
    expect(await claimReminder(s, loanId, "run-a")).toMatchObject({ claimed: true });
    const rows = await allDeliveries(s);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "reminder",
      type: "loan.overdue",
      recipientId: s.omar.id,
      status: "claimed",
      claimId: "run-a",
    });
  });

  it("lets one of two runs claim, and none after sent", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const [a, b] = await Promise.all([
      claimReminder(s, loanId, "run-a"),
      claimReminder(s, loanId, "run-b"),
    ]);
    expect([a.claimed, b.claimed].filter(Boolean)).toHaveLength(1);
    const winner = a.claimed ? "run-a" : "run-b";
    await s.t.mutation(internal.deliveries.reportResult, {
      eventId: a.eventId,
      claimId: winner,
      status: "sent",
    });
    expect((await claimReminder(s, loanId, "run-c")).claimed).toBe(false);
    expect((await claimReminder(s, loanId, winner)).claimed).toBe(false);
    expect(await allDeliveries(s)).toHaveLength(1);
  });

  it("lets a failed reminder be claimed again the same day, and a late sent replaces failed", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const { eventId } = await claimReminder(s, loanId, "run-a");
    const report = (claimId: string, status: "sent" | "failed") =>
      s.t.mutation(internal.deliveries.reportResult, {
        eventId,
        claimId,
        status,
        errorCode: status === "failed" ? "SEND_FAILED" : undefined,
      });
    await report("run-a", "failed");
    expect((await allDeliveries(s))[0].status).toBe("failed");

    // The same day's second run claims it again.
    expect((await claimReminder(s, loanId, "run-b")).claimed).toBe(true);
    expect((await allDeliveries(s))[0]).toMatchObject({ status: "claimed", claimId: "run-b" });

    // run-b holds the claim now, so run-a's late report is refused.
    expect(await report("run-a", "sent")).toEqual({ ok: false });
    await report("run-b", "failed");
    expect((await allDeliveries(s))[0].status).toBe("failed");
    // The email did go out: run-b's late sent replaces the failure.
    await report("run-b", "sent");
    expect((await allDeliveries(s))[0].status).toBe("sent");
    expect(await allDeliveries(s)).toHaveLength(1);
  });

  it("refuses a date that is not today, a loan that is not overdue, and unknown loans", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    expect((await claimReminder(s, loanId, "run-a", "2026-03-09")).claimed).toBe(false);
    expect((await claimReminder(s, loanId, "run-a", "2026-03-11")).claimed).toBe(false);
    const dueToday = await overdueLoan(s, TODAY);
    expect((await claimReminder(s, dueToday, "run-a")).claimed).toBe(false);
    const returned = await addLoan(s.t, {
      toolId: s.toolId,
      lenderId: s.maya.id,
      borrowerId: s.omar.id,
      startDate: "2026-03-01",
      endDate: "2026-03-05",
      status: "returned",
    });
    expect((await claimReminder(s, returned, "run-a")).claimed).toBe(false);
    expect((await claimReminder(s, "not-a-loan-id", "run-a")).claimed).toBe(false);
    expect(await allDeliveries(s)).toEqual([]);
  });

  it("is claimed again the next day under a new key", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    await claimReminder(s, loanId, "run-a");
    vi.setSystemTime(new Date("2026-03-11T12:00:00Z"));
    expect(await claimReminder(s, loanId, "run-b", "2026-03-11")).toMatchObject({ claimed: true });
    expect(await allDeliveries(s)).toHaveLength(2);
  });
});

describe("listOverdue", () => {
  const list = (s: S) => s.t.query(internal.deliveries.listOverdue, {});

  it("returns overdue loans with the borrower's name and email, and nothing else", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s, "2026-03-07");
    await overdueLoan(s, TODAY); // ends today: not overdue
    await addLoan(s.t, {
      toolId: s.toolId,
      lenderId: s.maya.id,
      borrowerId: s.omar.id,
      startDate: "2026-03-01",
      endDate: "2026-03-02",
      status: "returned",
    });
    expect(await list(s)).toEqual({
      date: TODAY,
      truncated: false,
      loans: [
        {
          loanId,
          toolName: "Cordless drill",
          endDate: "2026-03-07",
          daysOverdue: 3,
          borrower: { name: "Omar", email: "omar@example.com" },
        },
      ],
    });
  });

  it("leaves out loans already reminded today but keeps failed and unfinished ones", async () => {
    const s = await setup();
    const sentLoan = await overdueLoan(s);
    const failedLoan = await overdueLoan(s);
    const claimedLoan = await overdueLoan(s);
    for (const [loanId, status] of [
      [sentLoan, "sent"],
      [failedLoan, "failed"],
      [claimedLoan, "claimed"],
    ] as const) {
      await addDelivery(s.t, {
        loanId,
        recipientId: s.omar.id,
        key: `reminder:${loanId}:${TODAY}`,
        kind: "reminder",
        type: "loan.overdue",
        status,
      });
    }
    const ids = (await list(s)).loans.map((loan) => loan.loanId).sort();
    expect(ids).toEqual([failedLoan, claimedLoan].sort());
  });

  it("does not skip a loan that was reminded yesterday", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    await addDelivery(s.t, {
      loanId,
      recipientId: s.omar.id,
      key: `reminder:${loanId}:2026-03-09`,
      kind: "reminder",
      type: "loan.overdue",
      status: "sent",
    });
    expect((await list(s)).loans).toHaveLength(1);
  });

  async function manyOverdue(s: S, count: number) {
    await s.t.run(async (ctx) => {
      for (let i = 0; i < count; i++) {
        await ctx.db.insert("loans", {
          toolId: s.toolId,
          toolName: "Cordless drill",
          lenderId: s.maya.id,
          borrowerId: s.omar.id,
          startDate: "2026-03-01",
          endDate: "2026-03-05",
          status: "approved",
        });
      }
    });
  }

  it("returns at most 100 and says when there were more", async () => {
    const s = await setup();
    await manyOverdue(s, 101);
    const result = await list(s);
    expect(result.loans).toHaveLength(100);
    expect(result.truncated).toBe(true);
  });

  it("is not truncated at exactly 100", async () => {
    const s = await setup();
    await manyOverdue(s, 100);
    const result = await list(s);
    expect(result.loans).toHaveLength(100);
    expect(result.truncated).toBe(false);
  });
});

describe("sweepStuck", () => {
  async function seeded(
    s: S,
    status: "queued" | "dispatched" | "claimed",
    age: number,
    extra: { dispatchAttempts?: number; claimedUntil?: number; kind?: "notification" | "reminder" } = {},
  ) {
    const loanId = await overdueLoan(s);
    const reminder = extra.kind === "reminder";
    return addDelivery(s.t, {
      loanId,
      recipientId: s.omar.id,
      key: reminder ? `reminder:${loanId}:${TODAY}` : `${loanId}:loan.approved`,
      kind: extra.kind ?? "notification",
      type: reminder ? "loan.overdue" : "loan.approved",
      status,
      claimId: status === "claimed" ? "run-a" : undefined,
      dispatchAttempts: extra.dispatchAttempts ?? 1,
      claimedUntil: extra.claimedUntil,
      updatedAt: Date.now() - age,
    });
  }
  const sweep = (s: S) => s.t.mutation(internal.deliveries.sweepStuck, {});

  it("sends again a delivery left queued by a dead action, and it then goes through", async () => {
    const s = await setup();
    const id = await seeded(s, "queued", QUEUED_STUCK_AFTER_MS + MINUTE);
    await sweep(s);
    expect(await dispatchJobs(s)).toHaveLength(1);
    const fetchMock = stubFetch();
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await deliveryOf(s, id)).toMatchObject({ status: "dispatched", dispatchAttempts: 2 });
  });

  it("leaves a queued delivery alone while a retry may still be waiting (under an hour)", async () => {
    const s = await setup();
    const id = await seeded(s, "queued", QUEUED_STUCK_AFTER_MS - MINUTE);
    await sweep(s);
    expect(await dispatchJobs(s)).toHaveLength(0);
    expect((await deliveryOf(s, id))?.status).toBe("queued");
  });

  it("fails a stuck queued delivery that has used all its attempts, keeping its error code", async () => {
    const s = await setup();
    const id = await seeded(s, "queued", QUEUED_STUCK_AFTER_MS + MINUTE, { dispatchAttempts: 5 });
    await s.t.run((ctx) => ctx.db.patch(id, { errorCode: "UNREACHABLE" }));
    await sweep(s);
    expect(await deliveryOf(s, id)).toMatchObject({ status: "failed", errorCode: "UNREACHABLE" });
    expect(await dispatchJobs(s)).toHaveLength(0);
  });

  it("sends again a notification stuck dispatched or claimed for over 30 minutes", async () => {
    const s = await setup();
    const dispatched = await seeded(s, "dispatched", STUCK_AFTER_MS + MINUTE);
    const claimed = await seeded(s, "claimed", STUCK_AFTER_MS + MINUTE, {
      claimedUntil: Date.now() - MINUTE,
    });
    await sweep(s);
    for (const id of [dispatched, claimed]) {
      const after = await deliveryOf(s, id);
      expect(after?.status).toBe("queued");
      expect(after).not.toHaveProperty("claimId");
    }
    expect(await dispatchJobs(s)).toHaveLength(2);
  });

  it("leaves younger ones and a claim whose lease is still live", async () => {
    const s = await setup();
    const young = await seeded(s, "dispatched", STUCK_AFTER_MS - MINUTE);
    const live = await seeded(s, "claimed", STUCK_AFTER_MS + MINUTE, {
      claimedUntil: Date.now() + MINUTE,
    });
    await sweep(s);
    expect((await deliveryOf(s, young))?.status).toBe("dispatched");
    expect((await deliveryOf(s, live))?.status).toBe("claimed");
    expect(await dispatchJobs(s)).toHaveLength(0);
  });

  it("fails a stuck delivery that has used all its attempts", async () => {
    const s = await setup();
    const id = await seeded(s, "dispatched", STUCK_AFTER_MS + MINUTE, { dispatchAttempts: 5 });
    await sweep(s);
    expect(await deliveryOf(s, id)).toMatchObject({ status: "failed", errorCode: "TIMED_OUT" });
    expect(await dispatchJobs(s)).toHaveLength(0);
  });

  it("never sends a reminder again: a stuck one fails and the next run picks it up", async () => {
    const s = await setup();
    const id = await seeded(s, "claimed", STUCK_AFTER_MS + MINUTE, {
      kind: "reminder",
      claimedUntil: Date.now() - MINUTE,
    });
    await sweep(s);
    const row = await deliveryOf(s, id);
    expect(row).toMatchObject({ status: "failed", errorCode: "TIMED_OUT" });
    expect(await dispatchJobs(s)).toHaveLength(0);
    if (row === null) throw new Error("missing delivery");
    const again = await s.t.mutation(internal.deliveries.claimReminder, {
      loanId: row.loanId,
      date: TODAY,
      claimId: "run-b",
    });
    expect(again.claimed).toBe(true);
  });

  it("does not touch sent or failed rows", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const ids = await Promise.all(
      (["sent", "failed"] as const).map((status) =>
        addDelivery(s.t, {
          loanId,
          recipientId: s.omar.id,
          key: `${loanId}:${status}`,
          status,
          updatedAt: Date.now() - 10 * QUEUED_STUCK_AFTER_MS,
        }),
      ),
    );
    await sweep(s);
    expect((await Promise.all(ids.map((id) => deliveryOf(s, id)))).map((r) => r?.status)).toEqual([
      "sent",
      "failed",
    ]);
  });
});

describe("recordFailure", () => {
  const record = (s: S, args: { executionId: string; eventId?: string }) =>
    s.t.mutation(internal.deliveries.recordFailure, {
      workflow: "LendLoop: request notification",
      errorCode: "WORKFLOW_ERROR",
      ...args,
    });
  const failures = (s: S) => s.t.run((ctx) => ctx.db.query("automationFailures").collect());

  it("stores one row per workflow run, however often it is reported", async () => {
    const s = await setup();
    await record(s, { executionId: "42" });
    await record(s, { executionId: "42" });
    await record(s, { executionId: "43" });
    expect((await failures(s)).map((row) => row.executionId).sort()).toEqual(["42", "43"]);
  });

  it("fails the delivery that run was working on, but never one already sent", async () => {
    const s = await setup();
    await requestLoan(s);
    const row = await onlyDelivery(s);
    await s.t.mutation(internal.deliveries.claimNotification, { eventId: row.key, claimId: "run-a" });
    await record(s, { executionId: "1", eventId: row.key });
    expect(await deliveryOf(s, row._id)).toMatchObject({ status: "failed", errorCode: "WORKFLOW_ERROR" });
    expect((await failures(s))[0].deliveryId).toBe(row._id);

    await s.t.run((ctx) => ctx.db.patch(row._id, { status: "sent", errorCode: undefined }));
    await record(s, { executionId: "2", eventId: row.key });
    expect((await deliveryOf(s, row._id))?.status).toBe("sent");
  });

  it("accepts an unknown event id", async () => {
    const s = await setup();
    await record(s, { executionId: "9", eventId: "nope" });
    expect(await failures(s)).toHaveLength(1);
  });
});
