import { describe, expect, it } from "vitest";
import { rateLimitMessageFromError } from "./login-rate-limit";

describe("rateLimitMessageFromError", () => {
  it("rounds the wait up to whole minutes", () => {
    expect(rateLimitMessageFromError("rate_limited:840")).toBe("Too many sign-in attempts. Try again in 14 minutes.");
    expect(rateLimitMessageFromError("rate_limited:61")).toBe("Too many sign-in attempts. Try again in 2 minutes.");
  });

  it("uses the singular for one minute or less", () => {
    expect(rateLimitMessageFromError("rate_limited:60")).toBe("Too many sign-in attempts. Try again in 1 minute.");
    expect(rateLimitMessageFromError("rate_limited:1")).toBe("Too many sign-in attempts. Try again in 1 minute.");
  });

  it("ignores empty, malformed and other errors", () => {
    expect(rateLimitMessageFromError(null)).toBeNull();
    expect(rateLimitMessageFromError(undefined)).toBeNull();
    expect(rateLimitMessageFromError("")).toBeNull();
    expect(rateLimitMessageFromError("rate_limited:")).toBeNull();
    expect(rateLimitMessageFromError("rate_limited:0")).toBeNull();
    expect(rateLimitMessageFromError("rate_limited:-5")).toBeNull();
    expect(rateLimitMessageFromError("rate_limited:abc")).toBeNull();
    expect(rateLimitMessageFromError("rate_limited:1234567")).toBeNull();
    expect(rateLimitMessageFromError("account_locked:2026-01-01T00:00:00.000Z")).toBeNull();
    expect(rateLimitMessageFromError("Invalid username or password")).toBeNull();
    expect(rateLimitMessageFromError("CredentialsSignin")).toBeNull();
  });
});
