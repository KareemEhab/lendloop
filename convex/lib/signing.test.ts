import { describe, expect, it } from "vitest";
import {
  constantTimeEqual,
  sign,
  signedHeaders,
  verifySignature,
} from "./signing";

const SECRET = "s".repeat(32);
const NOW = 1_700_000_000;
const PATH = "/loan-events";
const BODY = '{"a":1}';

async function valid(overrides: Partial<Parameters<typeof verifySignature>[0]> = {}) {
  const headers = await signedHeaders({ secret: SECRET, path: PATH, rawBody: BODY, nowSeconds: NOW });
  return verifySignature({
    secret: SECRET,
    path: PATH,
    rawBody: BODY,
    timestampHeader: headers["X-LendLoop-Timestamp"],
    signatureHeader: headers["X-LendLoop-Signature"],
    nowSeconds: NOW,
    ...overrides,
  });
}

describe("signing", () => {
  it("matches an independently computed HMAC (the format n8n's Crypto node produces)", async () => {
    // Made with node:crypto: HMAC-SHA256 of `{timestamp}.{path}.{body}`, hex.
    expect(await sign({ secret: SECRET, path: PATH, rawBody: BODY, timestamp: NOW })).toBe(
      "v1=fb5de1c5b1a3862ee889bf5fd34e1c6ecceeb3fe33094e667038b85fe01fef88",
    );
  });

  it("accepts a valid signature", async () => {
    expect(await valid()).toBe(true);
  });

  it("refuses the wrong secret", async () => {
    expect(await valid({ secret: "t".repeat(32) })).toBe(false);
  });

  it("refuses a changed body", async () => {
    expect(await valid({ rawBody: '{"a":2}' })).toBe(false);
  });

  it("refuses a changed path", async () => {
    expect(await valid({ path: "/n8n/failures" })).toBe(false);
  });

  it("refuses a timestamp more than 300 seconds old or ahead, accepts the edge", async () => {
    const headers = await signedHeaders({ secret: SECRET, path: PATH, rawBody: BODY, nowSeconds: NOW });
    const check = (now: number) =>
      verifySignature({
        secret: SECRET,
        path: PATH,
        rawBody: BODY,
        timestampHeader: headers["X-LendLoop-Timestamp"],
        signatureHeader: headers["X-LendLoop-Signature"],
        nowSeconds: now,
      });
    expect(await check(NOW + 301)).toBe(false);
    expect(await check(NOW - 301)).toBe(false);
    expect(await check(NOW + 300)).toBe(true);
    expect(await check(NOW - 300)).toBe(true);
  });

  it("refuses a missing header", async () => {
    expect(await valid({ timestampHeader: null })).toBe(false);
    expect(await valid({ signatureHeader: null })).toBe(false);
  });

  it("refuses a signature without the v1= prefix, an empty one and a bad timestamp", async () => {
    const headers = await signedHeaders({ secret: SECRET, path: PATH, rawBody: BODY, nowSeconds: NOW });
    const signature = headers["X-LendLoop-Signature"];
    expect(await valid({ signatureHeader: signature.slice(3) })).toBe(false);
    expect(await valid({ signatureHeader: "" })).toBe(false);
    expect(await valid({ timestampHeader: "abc" })).toBe(false);
    expect(await valid({ timestampHeader: "" })).toBe(false);
  });

  it("refuses everything when the secret is missing or shorter than 32 characters", async () => {
    const short = "x".repeat(31);
    const headers = await signedHeaders({ secret: short, path: PATH, rawBody: BODY, nowSeconds: NOW });
    const args = {
      path: PATH,
      rawBody: BODY,
      timestampHeader: headers["X-LendLoop-Timestamp"],
      signatureHeader: headers["X-LendLoop-Signature"],
      nowSeconds: NOW,
    };
    expect(await verifySignature({ ...args, secret: short })).toBe(false);
    expect(await verifySignature({ ...args, secret: undefined })).toBe(false);
    expect(await verifySignature({ ...args, secret: "" })).toBe(false);
  });
});

describe("constantTimeEqual", () => {
  it("is true only for identical strings", () => {
    expect(constantTimeEqual("v1=abc", "v1=abc")).toBe(true);
    expect(constantTimeEqual("v1=abc", "v1=abd")).toBe(false);
    expect(constantTimeEqual("v1=abc", "v1=ab")).toBe(false);
    expect(constantTimeEqual("", "a")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
  });

  it("looks at every byte: a difference in the last place and in the first both count", () => {
    expect(constantTimeEqual("a".repeat(70), "a".repeat(69) + "b")).toBe(false);
    expect(constantTimeEqual("b" + "a".repeat(69), "a".repeat(70))).toBe(false);
  });
});
