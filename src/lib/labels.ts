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
