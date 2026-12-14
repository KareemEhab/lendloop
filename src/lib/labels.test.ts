import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "../../convex/lib/domain";
import { describeAudit, deliveryTypeLabel, errorCodeLabel, formatDateRange, loanStatusLabel } from "./labels";

describe("labels", () => {
  it("writes status in words, and says overdue", () => {
    expect(loanStatusLabel("pending", false)).toBe("Waiting for a decision");
    expect(loanStatusLabel("approved", false)).toBe("Approved");
    expect(loanStatusLabel("approved", true)).toBe("Overdue, not returned yet");
  });

  it("formats calendar days the same everywhere", () => {
    expect(formatDateRange("2026-03-10", "2026-03-12")).toBe("10 Mar 2026 to 12 Mar 2026");
    expect(formatDateRange("2026-03-10", "2026-03-10")).toBe("10 Mar 2026");
  });

  it("describes the audit log without free text, and calls the CLI the operator", () => {
    const base = { actorName: null, targetName: "Maya", targetId: "abc123xyz" };
    expect(describeAudit({ ...base, action: "role.changed", detail: "admin" })).toBe(
      "Operator made Maya an admin.",
    );
    expect(
      describeAudit({ ...base, actorName: "Root", action: "lender.trust_changed", detail: "untrusted" }),
    ).toBe("Root removed trusted status from Maya.");
    expect(describeAudit({ ...base, actorName: "Root", action: "listing.removed" })).toContain("123xyz");
  });

  it("explains every failure code in words, and says so when none was recorded", () => {
    for (const code of ERROR_CODES) expect(errorCodeLabel(code).length).toBeGreaterThan(10);
    expect(errorCodeLabel(undefined)).toBe("No reason was recorded.");
    expect(deliveryTypeLabel("loan.overdue")).toBe("Overdue reminder");
  });
});
