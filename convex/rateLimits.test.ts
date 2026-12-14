import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { enforceLimit, type LimitName } from "./lib/rateLimits";
import { addUser, newTest, setToday } from "./test.setup";

beforeEach(() => setToday("2026-03-10"));
afterEach(() => vi.useRealTimers());

const drill = {
  name: "Cordless drill",
  category: "power-tools",
  condition: "good",
  description: "Works well, comes with two batteries.",
} as const;

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data;
  }
  return undefined;
}

describe("createListing limit", () => {
  it("refuses the 21st listing in an hour, then allows it later", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    for (let i = 0; i < 20; i++) {
      await maya.as.mutation(api.tools.create, drill);
    }

    const refusal = await codeOf(maya.as.mutation(api.tools.create, drill));
    expect(refusal).toMatchObject({ code: "RATE_LIMITED" });
    expect((refusal as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);
    expect(await t.run((ctx) => ctx.db.query("tools").collect())).toHaveLength(20);

    vi.setSystemTime(new Date("2026-03-10T14:00:01Z"));
    await maya.as.mutation(api.tools.create, drill);
    expect(await t.run((ctx) => ctx.db.query("tools").collect())).toHaveLength(21);
  });

  it("does not let one user's limit affect another", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    const omar = await addUser(t, { name: "Omar" });
    for (let i = 0; i < 20; i++) {
      await maya.as.mutation(api.tools.create, drill);
    }
    expect(await codeOf(maya.as.mutation(api.tools.create, drill))).toMatchObject({
      code: "RATE_LIMITED",
    });
    await omar.as.mutation(api.tools.create, drill);
  });

  it("does not use up allowance when the request is invalid", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    for (let i = 0; i < 25; i++) {
      const data = await codeOf(maya.as.mutation(api.tools.create, { ...drill, name: "x" }));
      expect(data).toMatchObject({ code: "INVALID" });
    }
    for (let i = 0; i < 20; i++) {
      await maya.as.mutation(api.tools.create, drill);
    }
  });

  it("checks the sign-in before the limit", async () => {
    const t = newTest();
    expect(await codeOf(t.mutation(api.tools.create, drill))).toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });
});

describe("editListing limit", () => {
  it("is shared by update and remove, 60 an hour", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    const toolId = await maya.as.mutation(api.tools.create, drill);
    for (let i = 0; i < 60; i++) {
      await maya.as.mutation(api.tools.update, { toolId, name: `Drill ${i}` });
    }
    expect(
      await codeOf(maya.as.mutation(api.tools.update, { toolId, name: "One more" })),
    ).toMatchObject({ code: "RATE_LIMITED" });
    expect(await codeOf(maya.as.mutation(api.tools.remove, { toolId }))).toMatchObject({
      code: "RATE_LIMITED",
    });
    expect(await t.run((ctx) => ctx.db.get(toolId))).toMatchObject({ name: "Drill 59" });
  });
});

describe("limits used by later specs", () => {
  const allowances: [LimitName, number][] = [
    ["requestLoan", 10],
    ["changeLoan", 60],
    ["adminAction", 120],
  ];

  it.each(allowances)("%s refuses after %i uses in an hour", async (name, allowed) => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    const user = await t.run(async (ctx) => (await ctx.db.get(maya.id))!);
    await t.run(async (ctx) => {
      for (let i = 0; i < allowed; i++) await enforceLimit(ctx, name, user);
    });
    await expect(t.run((ctx) => enforceLimit(ctx, name, user))).rejects.toMatchObject({
      data: { code: "RATE_LIMITED" },
    });
  });

  it("requestPerLender allows 5 a day for one lender, and counts each lender apart", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    const user = await t.run(async (ctx) => (await ctx.db.get(maya.id))!);
    await t.run(async (ctx) => {
      for (let i = 0; i < 5; i++) await enforceLimit(ctx, "requestPerLender", user, "lender-a");
    });
    await expect(
      t.run((ctx) => enforceLimit(ctx, "requestPerLender", user, "lender-a")),
    ).rejects.toMatchObject({ data: { code: "RATE_LIMITED" } });
    await t.run((ctx) => enforceLimit(ctx, "requestPerLender", user, "lender-b"));
  });
});
