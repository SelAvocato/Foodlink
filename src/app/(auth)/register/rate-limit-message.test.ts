import { describe, expect, it } from "vitest";
import { MAX_RETRY_MINUTES, rateLimitMessage, retryAfterMinutes } from "./rate-limit-message";
import { interpretRegistrationResponse } from "./volunteer/registration-form-logic";
import { interpretDonorRegistrationResponse } from "./donor/donor-registration-logic";

describe("retryAfterMinutes", () => {
  it("rounds seconds up to whole minutes", () => {
    expect(retryAfterMinutes("556")).toBe(10);
    expect(retryAfterMinutes("60")).toBe(1);
    expect(retryAfterMinutes("61")).toBe(2);
  });

  it("never goes below 1 minute", () => {
    expect(retryAfterMinutes("1")).toBe(1);
  });

  it("never goes above the 15-minute window", () => {
    expect(retryAfterMinutes("900")).toBe(15);
    expect(retryAfterMinutes("3600")).toBe(15);
  });

  it("falls back to 15 for a missing, zero, negative or garbled header", () => {
    for (const header of [null, undefined, "", "  ", "0", "-5", "abc", "Wed, 21 Oct 2026 07:28:00 GMT"]) {
      expect(retryAfterMinutes(header)).toBe(MAX_RETRY_MINUTES);
    }
  });
});

describe("rateLimitMessage", () => {
  it("uses the singular for one minute", () => {
    expect(rateLimitMessage(1)).toBe("Too many sign-up attempts. Try again in 1 minute.");
  });

  it("uses the plural otherwise", () => {
    expect(rateLimitMessage(10)).toBe("Too many sign-up attempts. Try again in 10 minutes.");
  });
});

describe.each([
  ["volunteer", interpretRegistrationResponse],
  ["donor", interpretDonorRegistrationResponse],
] as const)("%s registration response on 429", (_name, interpret) => {
  it("builds its own message from Retry-After and ignores the server text", () => {
    const body = { error: "RATE_LIMITED", message: "<b>server text</b>" };
    expect(interpret(429, body, "556")).toEqual({
      kind: "rate_limited",
      message: "Too many sign-up attempts. Try again in 10 minutes.",
    });
  });

  it("falls back to 15 minutes without a Retry-After header", () => {
    expect(interpret(429, null)).toEqual({
      kind: "rate_limited",
      message: "Too many sign-up attempts. Try again in 15 minutes.",
    });
  });

  it("still treats other server errors as failed", () => {
    expect(interpret(500, null, "556")).toEqual({ kind: "failed" });
  });
});
