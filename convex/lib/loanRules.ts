import { addDays, daysInclusive, isRealDay } from "./dates";
import { LOAN_LIMITS } from "./domain";

export type LoanDateErrors = { startDate?: string; endDate?: string };

// The furthest start date a request may name, and the longest loan, as dates.
export function loanDateBounds(today: string, startDate?: string) {
  const maxStart = addDays(today, LOAN_LIMITS.maxDaysAhead);
  const maxEnd = addDays(
    startDate && isRealDay(startDate) ? startDate : today,
    LOAN_LIMITS.maxLoanDays - 1,
  );
  return { minStart: today, maxStart, maxEnd };
}

// Shared by the server (which enforces it) and the request form (which shows
// the messages next to the fields before anything is sent). `today` is UTC.
export function checkLoanDates(
  dates: { startDate: string; endDate: string },
  today: string,
): LoanDateErrors {
  const { startDate, endDate } = dates;
  const errors: LoanDateErrors = {};

  if (!isRealDay(startDate)) {
    errors.startDate = "Choose a start date.";
  } else if (startDate < today) {
    errors.startDate = "The start date can't be in the past.";
  } else if (startDate > addDays(today, LOAN_LIMITS.maxDaysAhead)) {
    errors.startDate = `Choose a start date within the next ${LOAN_LIMITS.maxDaysAhead} days.`;
  }

  if (!isRealDay(endDate)) {
    errors.endDate = "Choose an end date.";
  } else if (!errors.startDate && endDate < startDate) {
    errors.endDate = "The end date must be on or after the start date.";
  } else if (!errors.startDate && daysInclusive(startDate, endDate) > LOAN_LIMITS.maxLoanDays) {
    errors.endDate = `A loan can last up to ${LOAN_LIMITS.maxLoanDays} days.`;
  }
  return errors;
}

// Both ends count, so a loan ending on the 10th overlaps one starting on the 10th.
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

// BR-3: worked out, never stored.
export function isOverdue(
  loan: { status: string; endDate: string },
  today: string,
): boolean {
  return loan.status === "approved" && loan.endDate < today;
}
