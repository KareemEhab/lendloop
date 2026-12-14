// The one place that signs and checks calls between Convex and n8n (spec 005).
// Scheme: `v1=` + hex HMAC-SHA256 of `{timestamp}.{path}.{raw body}`. The path
// is part of the message, so a signature for one endpoint is useless on another.

export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";
export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const SIGNATURE_PREFIX = "v1=";
export const MAX_CLOCK_SKEW_SECONDS = 300;
export const MIN_SECRET_LENGTH = 32;
export const MAX_BODY_BYTES = 10 * 1024;

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

// A missing or short secret signs and accepts nothing.
export function isUsableSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= MIN_SECRET_LENGTH;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

// Compares without stopping at the first difference, so the time taken says
// nothing about how much of a guess was right. A length difference is folded
// into the result instead of returning early.
export function constantTimeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

export async function sign(args: {
  secret: string;
  path: string;
  rawBody: string;
  timestamp: number;
}): Promise<string> {
  const { secret, path, rawBody, timestamp } = args;
  return SIGNATURE_PREFIX + (await hmacHex(secret, `${timestamp}.${path}.${rawBody}`));
}

// Headers for an outgoing call. `nowSeconds` is a parameter so tests can fix it.
export async function signedHeaders(args: {
  secret: string;
  path: string;
  rawBody: string;
  nowSeconds?: number;
}): Promise<Record<string, string>> {
  const timestamp = args.nowSeconds ?? Math.floor(Date.now() / 1000);
  return {
    "Content-Type": "application/json",
    [TIMESTAMP_HEADER]: String(timestamp),
    [SIGNATURE_HEADER]: await sign({ ...args, timestamp }),
  };
}

// True only for a fresh timestamp and a matching signature over the raw body.
export async function verifySignature(args: {
  secret: string | undefined;
  path: string;
  rawBody: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  nowSeconds?: number;
}): Promise<boolean> {
  const { secret, timestampHeader, signatureHeader } = args;
  if (!isUsableSecret(secret)) return false;
  if (timestampHeader === null || signatureHeader === null) return false;
  if (!/^\d{1,12}$/.test(timestampHeader)) return false;
  const timestamp = Number(timestampHeader);
  const now = args.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > MAX_CLOCK_SKEW_SECONDS) return false;
  const expected = await sign({ secret, path: args.path, rawBody: args.rawBody, timestamp });
  return constantTimeEqual(expected, signatureHeader);
}
