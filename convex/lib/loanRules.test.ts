import { describe, expect, it } from "vitest";
import { addDays, daysInclusive, isRealDay } from "./dates";
import { checkLoanDates, isOverdue, loanDateBounds, rangesOverlap } from "./loanRules";

describe("dates", () => {
  it("accepts only real calendar days", () => {
    expect(isRealDay("2026-03-10")).toBe(true);
    expect(isRealDay("2028-02-29")).toBe(true);
    expect(isRealDay("2026-02-29")).toBe(false);
    expect(isRealDay("2026-02-30")).toBe(false);
    expect(isRealDay("2026-13-01")).toBe(false);
    expect(isRealDay("2026-3-1")).toBe(false);
    expect(isRealDay("2026-03-10T00:00:00Z")).toBe(false);
    expect(isRealDay("")).toBe(false);
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-03-10", 29)).toBe("2026-04-08");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-10", 0)).toBe("2026-03-10");
  });

  it("counts both ends", () => {
    expect(daysInclusive("2026-03-10", "2026-03-10")).toBe(1);
    expect(daysInclusive("2026-03-10", "2026-04-08")).toBe(30);
  });
});

describe("checkLoanDates", () => {
  const today = "2026-03-10";
  it("has no errors for a normal request", () => {
    expect(checkLoanDates({ startDate: "2026-03-10", endDate: "2026-03-12" }, today)).toEqual({});
  });
  it("points at the field that is wrong", () => {
    expect(checkLoanDates({ startDate: "2026-03-09", endDate: "2026-03-12" }, today)).toHaveProperty("startDate");
    expect(checkLoanDates({ startDate: "2026-03-12", endDate: "2026-03-11" }, today)).toHaveProperty("endDate");
    expect(checkLoanDates({ startDate: "2026-03-10", endDate: "2026-04-09" }, today)).toHaveProperty("endDate");
    expect(checkLoanDates({ startDate: "", endDate: "" }, today)).toEqual({
      startDate: "Choose a start date.",
      endDate: "Choose an end date.",
    });
  });
  it("gives the form the same limits the server uses", () => {
    expect(loanDateBounds(today, "2026-03-15")).toEqual({
      minStart: "2026-03-10",
      maxStart: "2027-03-10",
      maxEnd: "2026-04-13",
    });
  });
});

describe("overlap and overdue", () => {
  const loan = { startDate: "2026-03-10", endDate: "2026-03-15" };
  it("treats touching days as overlapping", () => {
    expect(rangesOverlap(loan, { startDate: "2026-03-15", endDate: "2026-03-16" })).toBe(true);
    expect(rangesOverlap(loan, { startDate: "2026-03-08", endDate: "2026-03-10" })).toBe(true);
    expect(rangesOverlap(loan, { startDate: "2026-03-16", endDate: "2026-03-17" })).toBe(false);
  });
  it("is overdue only when approved and the end date is before today", () => {
    expect(isOverdue({ status: "approved", endDate: "2026-03-09" }, "2026-03-10")).toBe(true);
    expect(isOverdue({ status: "approved", endDate: "2026-03-10" }, "2026-03-10")).toBe(false);
    expect(isOverdue({ status: "returned", endDate: "2026-03-01" }, "2026-03-10")).toBe(false);
    expect(isOverdue({ status: "pending", endDate: "2026-03-01" }, "2026-03-10")).toBe(false);
  });
});
