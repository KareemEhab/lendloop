import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { newTest } from "./test.setup";

afterEach(() => vi.useRealTimers());

const maya = {
  subject: "maya",
  issuer: "https://clerk.test",
  tokenIdentifier: "https://clerk.test|maya",
  name: "Maya",
  email: "Maya@Example.com",
};

describe("users.ensureCurrent", () => {
  it("creates one user with role user and no trust", async () => {
    const t = newTest();
    await t.withIdentity(maya).mutation(api.users.ensureCurrent, {});

    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      name: "Maya",
      email: "maya@example.com",
      role: "user",
      isTrustedLender: false,
    });
  });

  it("leaves one record after two calls", async () => {
    const t = newTest();
    const asMaya = t.withIdentity(maya);
    await asMaya.mutation(api.users.ensureCurrent, {});
    await asMaya.mutation(api.users.ensureCurrent, {});

    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(1);
  });

  it("keeps admin role and trust, and refreshes the name", async () => {
    const t = newTest();
    const asMaya = t.withIdentity(maya);
    await asMaya.mutation(api.users.ensureCurrent, {});
    await t.run(async (ctx) => {
      const user = await ctx.db.query("users").first();
      await ctx.db.patch(user!._id, { role: "admin", isTrustedLender: true });
    });

    await t
      .withIdentity({ ...maya, name: "Maya R." })
      .mutation(api.users.ensureCurrent, {});

    expect(await asMaya.query(api.users.me, {})).toEqual({
      name: "Maya R.",
      role: "admin",
      isTrustedLender: true,
    });
  });

  it("accepts a token without an email", async () => {
    const t = newTest();
    await t
      .withIdentity({ ...maya, email: undefined })
      .mutation(api.users.ensureCurrent, {});

    const [user] = await t.run((ctx) => ctx.db.query("users").collect());
    expect(user.email).toBeUndefined();
  });

  it("refuses a signed-out caller", async () => {
    const t = newTest();
    await expect(t.mutation(api.users.ensureCurrent, {})).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });
});

describe("users.me", () => {
  it("is null when signed out", async () => {
    expect(await newTest().query(api.users.me, {})).toBeNull();
  });

  it("is null until the record exists", async () => {
    const t = newTest();
    expect(await t.withIdentity(maya).query(api.users.me, {})).toBeNull();
  });

  it("returns only name, role and trust", async () => {
    const t = newTest();
    const asMaya = t.withIdentity(maya);
    await asMaya.mutation(api.users.ensureCurrent, {});
    expect(await asMaya.query(api.users.me, {})).toEqual({
      name: "Maya",
      role: "user",
      isTrustedLender: false,
    });
  });
});

describe("users.setRole", () => {
  it("makes the person with that email an admin", async () => {
    const t = newTest();
    const asMaya = t.withIdentity(maya);
    await asMaya.mutation(api.users.ensureCurrent, {});

    await t.mutation(internal.users.setRole, {
      email: " MAYA@example.com ",
      role: "admin",
    });
    expect((await asMaya.query(api.users.me, {}))?.role).toBe("admin");
  });

  it("fails when nobody matches", async () => {
    const t = newTest();
    await expect(
      t.mutation(internal.users.setRole, { email: "x@example.com", role: "admin" }),
    ).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
  });

  it("fails when two people share the email", async () => {
    const t = newTest();
    await t.run(async (ctx) => {
      for (const tokenIdentifier of ["a", "b"]) {
        await ctx.db.insert("users", {
          tokenIdentifier,
          name: "Twin",
          email: "twin@example.com",
          role: "user",
          isTrustedLender: false,
        });
      }
    });
    await expect(
      t.mutation(internal.users.setRole, { email: "twin@example.com", role: "admin" }),
    ).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
  });
});
