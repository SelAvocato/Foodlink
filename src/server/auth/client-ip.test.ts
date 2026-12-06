import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env.server", () => ({ getEnv: () => ({ AUTH_SECRET: "test-secret" }) }));

import { clientIp, hashIp, rateLimitKey } from "./client-ip";

function expectedHash(ip: string): string {
  return createHash("sha256").update(`test-secret:${ip}`).digest("hex").slice(0, 16);
}

describe("clientIp", () => {
  it("takes the first x-forwarded-for entry before x-real-ip", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.5, 70.41.3.18",
      "x-real-ip": "192.0.2.44",
    });
    expect(clientIp(headers)).toBe("203.0.113.5");
  });

  it("trims the first x-forwarded-for entry", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "  203.0.113.5 , 70.41.3.18" }))).toBe(
      "203.0.113.5",
    );
  });

  it("falls back to x-real-ip when x-forwarded-for is absent", () => {
    expect(clientIp(new Headers({ "x-real-ip": "192.0.2.44" }))).toBe("192.0.2.44");
  });

  it("returns undefined without headers or IP headers", () => {
    expect(clientIp()).toBeUndefined();
    expect(clientIp(new Headers())).toBeUndefined();
  });
});

describe("hashIp", () => {
  it("equals the first 16 characters of sha256(AUTH_SECRET + ip)", () => {
    expect(hashIp("203.0.113.5")).toBe(expectedHash("203.0.113.5"));
  });

  it("keeps the login behaviour for a missing IP", () => {
    expect(hashIp(undefined)).toBe("unknown");
  });
});

describe("rateLimitKey", () => {
  it("is the hash of the client IP", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.5, 70.41.3.18" });
    expect(rateLimitKey(headers)).toBe(expectedHash("203.0.113.5"));
  });

  it("uses the hash of the literal unknown when no IP header exists", () => {
    expect(rateLimitKey()).toBe(expectedHash("unknown"));
    expect(rateLimitKey(new Headers())).toBe(expectedHash("unknown"));
  });

  it("always returns 16 characters", () => {
    expect(rateLimitKey()).toHaveLength(16);
    expect(rateLimitKey(new Headers({ "x-real-ip": "192.0.2.44" }))).toHaveLength(16);
    expect(rateLimitKey(new Headers({ "x-forwarded-for": "" }))).toBe(expectedHash("unknown"));
  });
});
