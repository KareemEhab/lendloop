import type {
  AuditAction,
  AuditDetail,
  Category,
  Condition,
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
