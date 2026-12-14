import { describe, expect, it } from "vitest";
import { modules } from "./test.setup";

// Spec rule 3: public functions never take a user id, role or owner id for
// the caller. This reads every public function's argument names and checks.
const FORBIDDEN_ARGS = ["role", "userId", "ownerId", "lenderId", "borrowerId", "tokenIdentifier"];

// userId here names the person being changed, never the caller, and the function
// starts with requireAdmin (spec 004). Anything added here needs the same reason.
const TARGETS_ANOTHER_USER = ["./admin.ts:setTrustedLender"];

type Exported = { isPublic?: true; isInternal?: true; exportArgs?: () => string };

async function allExports() {
  const found: { name: string; fn: Exported }[] = [];
  for (const [path, load] of Object.entries(modules)) {
    // api and internal are proxies that answer yes to every property.
    if (path.startsWith("./_generated/")) continue;
    const mod = (await load()) as Record<string, Exported>;
    for (const [name, fn] of Object.entries(mod)) {
      if (fn?.isPublic || fn?.isInternal) found.push({ name: `${path}:${name}`, fn });
    }
  }
  return found;
}

function argNames(fn: Exported): string[] {
  const exported = JSON.parse(fn.exportArgs?.() ?? "{}") as {
    value?: Record<string, unknown>;
  };
  return Object.keys(exported.value ?? {});
}

describe("public API surface", () => {
  it("finds the functions to check", async () => {
    const names = (await allExports()).map((f) => f.name);
    expect(names).toContain("./tools.ts:create");
    expect(names).toContain("./users.ts:setRole");
  });

  it("keeps setRole internal", async () => {
    const setRole = (await allExports()).find((f) => f.name === "./users.ts:setRole");
    expect(setRole?.fn.isInternal).toBe(true);
    expect(setRole?.fn.isPublic).toBeUndefined();
  });

  it("has no public function that takes a role or a user id", async () => {
    const offenders = (await allExports())
      .filter((f) => f.fn.isPublic && !TARGETS_ANOTHER_USER.includes(f.name))
      .filter((f) => argNames(f.fn).some((arg) => FORBIDDEN_ARGS.includes(arg)))
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });
});
