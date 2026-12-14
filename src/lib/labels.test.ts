import { describe, expect, it } from "vitest";
import { DELIVERY_TYPES, ERROR_CODES } from "../../convex/lib/domain";
import {
  activityLabel,
  describeAudit,
  deliveryTypeLabel,
  errorCodeLabel,
  formatDateRange,
  formatRelative,
  loanStatusLabel,
} from "./labels";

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

  it("words each kind of activity, and hides the reason for a failure", () => {
    expect(activityLabel("loan.created", "sent")).toBe("Request sent to the lender");
    expect(activityLabel("loan.approved", "sent")).toBe("Approval sent to the borrower");
    expect(activityLabel("loan.overdue", "sent")).toBe("Reminder sent");
    for (const type of DELIVERY_TYPES) {
      expect(activityLabel(type, "failed")).toBe("Notification could not be sent");
      expect(activityLabel(type, "sent")).not.toMatch(/failed|error/i);
    }
  });

  it("writes relative time in plain English, rounding down", () => {
    const now = Date.parse("2026-03-10T12:00:00Z");
    const ago = (ms: number) => formatRelative(now - ms, now);
    expect(ago(20_000)).toBe("just now");
    expect(ago(-5_000)).toBe("just now");
    expect(ago(60_000)).toBe("1 minute ago");
    expect(ago(59 * 60_000)).toBe("59 minutes ago");
    expect(ago(60 * 60_000)).toBe("1 hour ago");
    expect(ago(5 * 3_600_000)).toBe("5 hours ago");
    expect(ago(86_400_000)).toBe("yesterday");
    expect(ago(2 * 86_400_000)).toBe("2 days ago");
    expect(ago(45 * 86_400_000)).toBe("last month");
    expect(ago(800 * 86_400_000)).toBe("2 years ago");
  });
});
