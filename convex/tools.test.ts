import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { TOOL_LIMITS } from "./lib/domain";
import { addLoan, addTool, addUser, newTest, setToday } from "./test.setup";

const TODAY = "2026-03-10";
const board = { paginationOpts: { numItems: 20, cursor: null } };
const drill = {
  name: "Cordless drill",
  category: "power-tools",
  condition: "good",
  description: "Works well, comes with two batteries.",
} as const;

beforeEach(() => setToday(TODAY));
afterEach(() => vi.useRealTimers());

// Two neighbors, an admin, and one tool owned by Maya.
async function setup() {
  const t = newTest();
  const maya = await addUser(t, { name: "Maya" });
  const omar = await addUser(t, { name: "Omar" });
  const root = await addUser(t, { name: "Root", role: "admin" });
  const toolId = await addTool(t, maya.id);
  return { t, maya, omar, root, toolId };
}

function lend(
  s: Awaited<ReturnType<typeof setup>>,
  startDate: string,
  endDate: string,
  status: "approved" | "pending" | "returned" = "approved",
) {
  return addLoan(s.t, {
    toolId: s.toolId,
    lenderId: s.maya.id,
    borrowerId: s.omar.id,
    startDate,
    endDate,
    status,
  });
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code;
  }
  return "NO_ERROR";
}

describe("tools.listPublic", () => {
  it("returns objects with exactly the keys name and category", async () => {
    const { t } = await setup();
    const tools = await t.query(api.tools.listPublic, {});
    expect(tools).toEqual([{ name: "Cordless drill", category: "power-tools" }]);
    expect(Object.keys(tools[0]).sort()).toEqual(["category", "name"]);
  });

  it("works signed out and lists the newest first", async () => {
    const s = await setup();
    await addTool(s.t, s.omar.id, { name: "Hedge trimmer", category: "garden" });
    const names = (await s.t.query(api.tools.listPublic, {})).map((x) => x.name);
    expect(names).toEqual(["Hedge trimmer", "Cordless drill"]);
  });

  it("leaves out a tool on loan, even an overdue one", async () => {
    const s = await setup();
    await lend(s, "2026-03-01", "2026-03-05");
    expect(await s.t.query(api.tools.listPublic, {})).toEqual([]);
  });

  it("keeps a tool whose approved loan starts in the future", async () => {
    const s = await setup();
    await lend(s, "2026-03-11", "2026-03-15");
    expect(await s.t.query(api.tools.listPublic, {})).toHaveLength(1);
  });

  it("keeps a tool with only pending or returned loans", async () => {
    const s = await setup();
    await lend(s, "2026-03-09", "2026-03-12", "pending");
    await lend(s, "2026-03-01", "2026-03-05", "returned");
    expect(await s.t.query(api.tools.listPublic, {})).toHaveLength(1);
  });

  it("stops at 60 tools", async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      for (let i = 0; i < 65; i++) {
        await ctx.db.insert("tools", {
          ownerId: s.maya.id,
          name: `Tool ${i}`,
          category: "other",
          condition: "fair",
          description: "A tool for testing the limit.",
        });
      }
    });
    expect(await s.t.query(api.tools.listPublic, {})).toHaveLength(60);
  });
});

describe("tools.list", () => {
  it("is refused when signed out", async () => {
    const { t } = await setup();
    expect(await codeOf(t.query(api.tools.list, board))).toBe("UNAUTHENTICATED");
  });

  it("shows tool fields, owner name and trust, and no ids or emails", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.patch(s.maya.id, { isTrustedLender: true }));
    const { page } = await s.omar.as.query(api.tools.list, board);

    expect(page).toHaveLength(1);
    expect(Object.keys(page[0]).sort()).toEqual([
      "_creationTime",
      "_id",
      "category",
      "condition",
      "description",
      "isAvailable",
      "isMine",
      "name",
      "owner",
    ]);
    expect(page[0].owner).toEqual({ name: "Maya", isTrustedLender: true });
    expect(page[0]).toMatchObject({ isAvailable: true, isMine: false });
  });

  it("marks my own tools", async () => {
    const s = await setup();
    const { page } = await s.maya.as.query(api.tools.list, board);
    expect(page[0].isMine).toBe(true);
  });

  it("shows a tool on loan as not available", async () => {
    const s = await setup();
    await lend(s, "2026-03-09", "2026-03-12");
    const { page } = await s.omar.as.query(api.tools.list, board);
    expect(page[0].isAvailable).toBe(false);
  });

  it("keeps an approved loan that starts in the future available today", async () => {
    const s = await setup();
    await lend(s, "2026-03-11", "2026-03-12");
    const { page } = await s.omar.as.query(api.tools.list, board);
    expect(page[0].isAvailable).toBe(true);
  });

  it("filters by category", async () => {
    const s = await setup();
    await addTool(s.t, s.omar.id, { name: "Rake", category: "garden" });
    const { page } = await s.omar.as.query(api.tools.list, {
      ...board,
      category: "garden",
    });
    expect(page.map((tool) => tool.name)).toEqual(["Rake"]);
  });

  it("pages newest first", async () => {
    const s = await setup();
    await addTool(s.t, s.omar.id, { name: "Rake", category: "garden" });
    const first = await s.omar.as.query(api.tools.list, {
      paginationOpts: { numItems: 1, cursor: null },
    });
    expect(first.page.map((tool) => tool.name)).toEqual(["Rake"]);
    expect(first.isDone).toBe(false);

    const second = await s.omar.as.query(api.tools.list, {
      paginationOpts: { numItems: 1, cursor: first.continueCursor },
    });
    expect(second.page.map((tool) => tool.name)).toEqual(["Cordless drill"]);
  });
});

describe("tools.listMine", () => {
  it("is refused when signed out", async () => {
    const { t } = await setup();
    expect(await codeOf(t.query(api.tools.listMine, {}))).toBe("UNAUTHENTICATED");
  });

  it("returns only my tools, with availability", async () => {
    const s = await setup();
    await addTool(s.t, s.omar.id, { name: "Rake", category: "garden" });
    await lend(s, "2026-03-09", "2026-03-12");

    const mine = await s.maya.as.query(api.tools.listMine, {});
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: "Cordless drill", isAvailable: false });
    expect(mine[0]).not.toHaveProperty("ownerId");
  });
});

describe("tools.create", () => {
  it("is refused when signed out", async () => {
    const { t } = await setup();
    expect(await codeOf(t.mutation(api.tools.create, drill))).toBe("UNAUTHENTICATED");
  });

  it("takes the owner from the session and trims the text", async () => {
    const s = await setup();
    const id = await s.omar.as.mutation(api.tools.create, {
      ...drill,
      name: "  Hand saw  ",
      description: "  Sharp, 20 inch blade.  ",
    });
    const tool = await s.t.run((ctx) => ctx.db.get(id));
    expect(tool).toMatchObject({
      ownerId: s.omar.id,
      name: "Hand saw",
      description: "Sharp, 20 inch blade.",
    });
  });

  it.each([
    ["a one-letter name", { name: "x" }],
    ["a name that is only spaces", { name: "    " }],
    ["a name over 80 characters", { name: "n".repeat(81) }],
    ["a short description", { description: "too short" }],
    ["a description over 500 characters", { description: "d".repeat(501) }],
  ])("refuses %s", async (_label, change) => {
    const s = await setup();
    const code = await codeOf(s.omar.as.mutation(api.tools.create, { ...drill, ...change }));
    expect(code).toBe("INVALID");
  });

  it("accepts the shortest and longest allowed text", async () => {
    const s = await setup();
    await s.omar.as.mutation(api.tools.create, {
      ...drill,
      name: "ab",
      description: "d".repeat(TOOL_LIMITS.descriptionMax),
    });
    await s.omar.as.mutation(api.tools.create, {
      ...drill,
      name: "n".repeat(TOOL_LIMITS.nameMax),
      description: "d".repeat(TOOL_LIMITS.descriptionMin),
    });
  });

  it("refuses a 101st listing", async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      for (let i = 0; i < TOOL_LIMITS.maxListingsPerUser; i++) {
        await ctx.db.insert("tools", {
          ownerId: s.omar.id,
          name: `Tool ${i}`,
          category: "other",
          condition: "fair",
          description: "A tool for testing the limit.",
        });
      }
    });
    expect(await codeOf(s.omar.as.mutation(api.tools.create, drill))).toBe("CONFLICT");
  });
});

describe("tools.update", () => {
  it("is refused when signed out", async () => {
    const s = await setup();
    const code = await codeOf(s.t.mutation(api.tools.update, { toolId: s.toolId, name: "New" }));
    expect(code).toBe("UNAUTHENTICATED");
  });

  it("lets the owner change some fields and keeps the rest", async () => {
    const s = await setup();
    await s.maya.as.mutation(api.tools.update, {
      toolId: s.toolId,
      name: "  Impact driver ",
      condition: "fair",
    });
    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).toMatchObject({
      name: "Impact driver",
      condition: "fair",
      category: "power-tools",
      description: "Works well, comes with two batteries.",
    });
  });

  it("refuses invalid text", async () => {
    const s = await setup();
    const code = await codeOf(
      s.maya.as.mutation(api.tools.update, { toolId: s.toolId, name: "x" }),
    );
    expect(code).toBe("INVALID");
  });

  it("refuses another user", async () => {
    const s = await setup();
    const code = await codeOf(
      s.omar.as.mutation(api.tools.update, { toolId: s.toolId, name: "Mine now" }),
    );
    expect(code).toBe("FORBIDDEN");
    expect((await s.t.run((ctx) => ctx.db.get(s.toolId)))?.name).toBe("Cordless drill");
  });

  it("refuses an admin who does not own the tool", async () => {
    const s = await setup();
    const code = await codeOf(
      s.root.as.mutation(api.tools.update, { toolId: s.toolId, name: "Admin edit" }),
    );
    expect(code).toBe("FORBIDDEN");
  });

  it("reports a missing tool", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.toolId));
    const code = await codeOf(
      s.maya.as.mutation(api.tools.update, { toolId: s.toolId, name: "Ghost" }),
    );
    expect(code).toBe("NOT_FOUND");
  });
});

describe("tools.remove", () => {
  it("is refused when signed out", async () => {
    const s = await setup();
    expect(await codeOf(s.t.mutation(api.tools.remove, { toolId: s.toolId }))).toBe(
      "UNAUTHENTICATED",
    );
  });

  it("lets the owner delete, cancelling pending requests and keeping history", async () => {
    const s = await setup();
    const pending = await lend(s, "2026-03-20", "2026-03-22", "pending");
    const returned = await lend(s, "2026-03-01", "2026-03-03", "returned");

    await s.maya.as.mutation(api.tools.remove, { toolId: s.toolId });

    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).toBeNull();
    expect((await s.t.run((ctx) => ctx.db.get(pending)))?.status).toBe("cancelled");
    expect((await s.t.run((ctx) => ctx.db.get(returned)))?.status).toBe("returned");
  });

  it("is refused while a loan is approved, even one that starts later", async () => {
    const s = await setup();
    await lend(s, "2026-03-20", "2026-03-22");
    const code = await codeOf(s.maya.as.mutation(api.tools.remove, { toolId: s.toolId }));
    expect(code).toBe("CONFLICT");
    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).not.toBeNull();
  });

  it("allows deleting again once the loan is returned", async () => {
    const s = await setup();
    await lend(s, "2026-03-01", "2026-03-03", "returned");
    await s.maya.as.mutation(api.tools.remove, { toolId: s.toolId });
    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).toBeNull();
  });

  it("refuses another user and leaves the tool and requests alone", async () => {
    const s = await setup();
    const pending = await lend(s, "2026-03-20", "2026-03-22", "pending");
    const code = await codeOf(s.omar.as.mutation(api.tools.remove, { toolId: s.toolId }));
    expect(code).toBe("FORBIDDEN");
    expect(await s.t.run((ctx) => ctx.db.get(s.toolId))).not.toBeNull();
    expect((await s.t.run((ctx) => ctx.db.get(pending)))?.status).toBe("pending");
  });

  it("refuses an admin who does not own the tool", async () => {
    const s = await setup();
    const code = await codeOf(s.root.as.mutation(api.tools.remove, { toolId: s.toolId }));
    expect(code).toBe("FORBIDDEN");
  });

  it("reports a missing tool", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.toolId));
    expect(await codeOf(s.maya.as.mutation(api.tools.remove, { toolId: s.toolId }))).toBe(
      "NOT_FOUND",
    );
  });
});
