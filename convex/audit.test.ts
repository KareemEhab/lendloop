import { describe, expect, it } from "vitest";
import { internal } from "./_generated/api";
import { writeAudit } from "./lib/audit";
import { addUser, modules, newTest } from "./test.setup";

describe("audit log", () => {
  it("records a role change with no actor", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya", email: "maya@example.com" });

    await t.mutation(internal.users.setRole, { email: "maya@example.com", role: "admin" });

    const rows = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: null,
      action: "role.changed",
      targetId: maya.id,
      detail: "admin",
    });
    expect(Object.keys(rows[0]).sort()).toEqual(
      ["_creationTime", "_id", "action", "actorId", "at", "detail", "targetId"],
    );
  });

  it("writes nothing when the action is refused", async () => {
    const t = newTest();
    await expect(
      t.mutation(internal.users.setRole, { email: "nobody@example.com", role: "admin" }),
    ).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("auditLog").collect())).toEqual([]);
  });

  it("is ready for the actions of specs 004 and 005", async () => {
    const t = newTest();
    const root = await addUser(t, { name: "Root", role: "admin" });
    await t.run(async (ctx) => {
      await writeAudit(ctx, { actorId: root.id, action: "lender.trust_changed", targetId: "x", detail: "trusted" });
      await writeAudit(ctx, { actorId: root.id, action: "listing.removed", targetId: "y" });
      await writeAudit(ctx, { actorId: root.id, action: "delivery.retried", targetId: "z" });
    });
    expect(await t.run((ctx) => ctx.db.query("auditLog").collect())).toHaveLength(3);
  });

  it("has no Convex function that can change the log", async () => {
    const offenders: string[] = [];
    for (const [path, load] of Object.entries(modules)) {
      if (path.startsWith("./_generated/")) continue;
      const source = await load();
      for (const [name, fn] of Object.entries(source as Record<string, { isPublic?: true; isMutation?: true }>)) {
        // Reading the log (admin.listAudit) is fine; only a public mutation is a risk.
        if (fn?.isPublic && fn.isMutation && /audit/i.test(`${path}${name}`)) offenders.push(`${path}:${name}`);
      }
    }
    expect(offenders).toEqual([]);
    // The helper is a plain function, not a registered Convex function.
    expect((writeAudit as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});
