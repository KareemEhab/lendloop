import type {
  AuditAction,
  AuditDetail,
  Category,
  Condition,
  DeliveryErrorCode,
  DeliveryType,
  LoanStatus,
} from "@convex/lib/domain";

export const CATEGORY_LABELS: Record<Category, string> = {
  "power-tools": "Power tools",
  "hand-tools": "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  "like-new": "Like new",
  good: "Good",
  fair: "Fair",
};

const STATUS_LABELS: Record<LoanStatus, string> = {
  pending: "Waiting for a decision",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

// Status is always words. An approved loan past its end date says so.
export function loanStatusLabel(status: LoanStatus, isOverdue: boolean): string {
  return isOverdue ? "Overdue, not returned yet" : STATUS_LABELS[status];
}

// "2026-03-10" is a calendar day, not a moment, so it is formatted in UTC to
// stay the same day wherever the reader is.
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

export function formatDateRange(start: string, end: string): string {
  return start === end ? formatDay(start) : `${formatDay(start)} to ${formatDay(end)}`;
}

// Audit times are real moments, so they say which clock they use.
export function formatInstant(at: number): string {
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(at))} UTC`;
}

// One plain sentence per log row. The log holds no free text, so this is
// built only from the fixed action and detail values and the names read now.
export function describeAudit(row: {
  action: AuditAction;
  detail?: AuditDetail;
  actorName: string | null;
  targetName: string | null;
  targetId: string;
}): string {
  const actor = row.actorName ?? "Operator";
  const target = row.targetName ?? "someone";
  switch (row.action) {
    case "role.changed":
      return `${actor} made ${target} ${row.detail === "admin" ? "an admin" : "a regular user"}.`;
    case "listing.removed":
      return `${actor} removed a listing (reference ${row.targetId.slice(-6)}).`;
    case "lender.trust_changed":
      return row.detail === "trusted"
        ? `${actor} marked ${target} as a trusted lender.`
        : `${actor} removed trusted status from ${target}.`;
    case "delivery.retried":
      return `${actor} retried a failed message.`;
  }
}

const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
  "loan.created": "New request",
  "loan.approved": "Request approved",
  "loan.declined": "Request declined",
  "loan.cancelled": "Request cancelled",
  "loan.returned": "Tool returned",
  "loan.overdue": "Overdue reminder",
};

export function deliveryTypeLabel(type: DeliveryType): string {
  return DELIVERY_TYPE_LABELS[type];
}

// What went wrong, in words an operator can act on. The codes are a fixed
// list, so this never repeats anything a person typed.
const ERROR_LABELS: Record<DeliveryErrorCode, string> = {
  SEND_FAILED: "The email could not be sent.",
  NO_EMAIL: "The person has no email address.",
  BAD_RESPONSE: "n8n or Convex answered with something unexpected.",
  WORKFLOW_ERROR: "A workflow stopped with an error.",
  TRUNCATED: "More overdue loans than one run can handle.",
  UNREACHABLE: "n8n could not be reached, or is not set up.",
  REJECTED: "n8n refused the message.",
  TIMED_OUT: "n8n did not finish in time.",
};

export function errorCodeLabel(code: DeliveryErrorCode | undefined): string {
  return code ? ERROR_LABELS[code] : "No reason was recorded.";
}

// Spec 007: one line per thing the automation did. Wording is about what was
// sent and to whom, never the technical detail. A cancellation can go to either
// person (the lender when the borrower cancels, the borrower when the listing
// is removed), and the activity data does not say which, so that line stays
// neutral.
const ACTIVITY_SENT_LABELS: Record<DeliveryType, string> = {
  "loan.created": "Request sent to the lender",
  "loan.approved": "Approval sent to the borrower",
  "loan.declined": "Decline sent to the borrower",
  "loan.cancelled": "Cancellation notice sent",
  "loan.returned": "Return notice sent to the borrower",
  "loan.overdue": "Reminder sent",
};

export function activityLabel(type: DeliveryType, status: "sent" | "failed"): string {
  return status === "sent" ? ACTIVITY_SENT_LABELS[type] : "Notification could not be sent";
}

const RELATIVE_UNITS: ReadonlyArray<{ unit: Intl.RelativeTimeFormatUnit; ms: number; max: number }> = [
  { unit: "minute", ms: 60_000, max: 60 },
  { unit: "hour", ms: 3_600_000, max: 24 },
  { unit: "day", ms: 86_400_000, max: 30 },
  { unit: "month", ms: 30 * 86_400_000, max: 12 },
  { unit: "year", ms: 365 * 86_400_000, max: Infinity },
];

const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

// "2 days ago", "yesterday", "just now". Always rounds down, so "59 minutes"
// never reads as "1 hour". A time in the future (a slightly fast clock) counts
// as just now. `now` is passed in so the result is the same for the same inputs.
export function formatRelative(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < 60_000) return "just now";
  for (const { unit, ms, max } of RELATIVE_UNITS) {
    const amount = Math.floor(elapsed / ms);
    if (amount < max) return relativeFormat.format(-amount, unit);
  }
  // Unreachable: the last unit has no upper limit.
  return formatInstant(at);
}
