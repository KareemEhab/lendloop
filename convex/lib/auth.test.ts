import { describe, expect, it } from "vitest";
import { requireAdmin, requireUser } from "./auth";
import { addUser, newTest } from "../test.setup";

describe("requireUser", () => {
  it("refuses a signed-out caller", async () => {
    const t = newTest();
    await expect(t.run((ctx) => requireUser(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  it("refuses a signed-in caller who has no record yet", async () => {
    const t = newTest();
    await expect(
      t
        .withIdentity({ subject: "ghost", tokenIdentifier: "https://clerk.test|ghost" })
        .run((ctx) => requireUser(ctx)),
    ).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });
  });

  it("returns the caller's record", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    const user = await maya.as.run((ctx) => requireUser(ctx));
    expect(user._id).toBe(maya.id);
  });
});

describe("requireAdmin", () => {
  it("refuses a signed-out caller", async () => {
    const t = newTest();
    await expect(t.run((ctx) => requireAdmin(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  it("refuses a user", async () => {
    const t = newTest();
    const maya = await addUser(t, { name: "Maya" });
    await expect(maya.as.run((ctx) => requireAdmin(ctx))).rejects.toMatchObject({
      data: { code: "FORBIDDEN" },
    });
  });

  it("accepts an admin", async () => {
    const t = newTest();
    const root = await addUser(t, { name: "Root", role: "admin" });
    const user = await root.as.run((ctx) => requireAdmin(ctx));
    expect(user._id).toBe(root.id);
  });
});

