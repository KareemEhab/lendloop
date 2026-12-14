import { ERROR_CODES, type DeliveryErrorCode } from "./domain";

// Strict parsers for what n8n sends us: exactly the listed keys, each the
// right type and size. Anything else is a 400, so a bug on the n8n side shows
// up at once instead of being half-accepted.

type Json = Record<string, unknown>;

function asObject(value: unknown, keys: readonly string[], optional: readonly string[] = []): Json | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const object = value as Json;
  const allowed = new Set([...keys, ...optional]);
  for (const key of Object.keys(object)) if (!allowed.has(key)) return null;
  for (const key of keys) if (!(key in object)) return null;
  return object;
}

// Printable ASCII with no spaces: ids, keys and execution numbers.
const TOKEN = /^[\x21-\x7e]{1,100}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WORKFLOW = /^[A-Za-z0-9 :_.\-]{1,100}$/;

function token(value: unknown): string | null {
  return typeof value === "string" && TOKEN.test(value) ? value : null;
}

function errorCode(value: unknown): DeliveryErrorCode | null {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value)
    ? (value as DeliveryErrorCode)
    : null;
}

export function parseEmpty(value: unknown): Record<string, never> | null {
  return asObject(value, []) ? {} : null;
}

export function parseNotificationClaim(value: unknown) {
  const o = asObject(value, ["eventId", "claimId"]);
  if (!o) return null;
  const eventId = token(o.eventId);
  const claimId = token(o.claimId);
  return eventId && claimId ? { eventId, claimId } : null;
}

export function parseReminderClaim(value: unknown) {
  const o = asObject(value, ["loanId", "date", "claimId"]);
  if (!o) return null;
  const loanId = token(o.loanId);
  const claimId = token(o.claimId);
  const date = typeof o.date === "string" && DAY.test(o.date) ? o.date : null;
  return loanId && claimId && date ? { loanId, date, claimId } : null;
}

export function parseResult(value: unknown) {
  const o = asObject(value, ["eventId", "claimId", "status"], ["errorCode"]);
  if (!o) return null;
  const eventId = token(o.eventId);
  const claimId = token(o.claimId);
  if (!eventId || !claimId) return null;
  if (o.status === "sent") {
    return "errorCode" in o ? null : { eventId, claimId, status: "sent" as const };
  }
  if (o.status === "failed") {
    const code = "errorCode" in o ? errorCode(o.errorCode) : "SEND_FAILED";
    return code ? { eventId, claimId, status: "failed" as const, errorCode: code } : null;
  }
  return null;
}

export function parseFailure(value: unknown) {
  const o = asObject(value, ["workflow", "executionId", "errorCode"], ["eventId"]);
  if (!o) return null;
  const workflow = typeof o.workflow === "string" && WORKFLOW.test(o.workflow) ? o.workflow : null;
  const executionId = token(o.executionId);
  const code = errorCode(o.errorCode);
  if (!workflow || !executionId || !code) return null;
  if ("eventId" in o) {
    const eventId = token(o.eventId);
    return eventId ? { workflow, executionId, errorCode: code, eventId } : null;
  }
  return { workflow, executionId, errorCode: code };
}
