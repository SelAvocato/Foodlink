import { describe, expect, it, vi } from "vitest";
import { checkRateLimit, retryMessage, SIGNUP_RATE_LIMIT } from "./rate-limit";

const KEY = "0123456789abcdef";
const WINDOW_START = new Date("2026-12-06T00:00:00.000Z");

function storeReturning(count: number, now: Date) {
  return { hit: vi.fn().mockResolvedValue({ count, windowStart: WINDOW_START, now }) };
}

const args = { bucket: "signup", keyHash: KEY, limit: 3, windowSeconds: 900 };

describe("checkRateLimit", () => {
  it("allows the first three counted hits", async () => {
    for (const count of [1, 2, 3]) {
      const store = storeReturning(count, WINDOW_START);
      await expect(checkRateLimit({ store }, args)).resolves.toEqual({ ok: true });
    }
  });

  it("refuses the fourth hit", async () => {
    const store = storeReturning(4, WINDOW_START);
    await expect(checkRateLimit({ store }, args)).resolves.toEqual({
      ok: false,
      retryAfterSeconds: 900,
    });
  });

  it("computes the retry from the store's now, not Date.now()", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00.000Z"));
    try {
      const now = new Date(WINDOW_START.getTime() + 300_000);
      const store = storeReturning(4, now);
      await expect(checkRateLimit({ store }, args)).resolves.toEqual({
        ok: false,
        retryAfterSeconds: 600,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rounds a partial second up", async () => {
    const now = new Date(WINDOW_START.getTime() + 898_500);
    const store = storeReturning(4, now);
    await expect(checkRateLimit({ store }, args)).resolves.toEqual({
      ok: false,
      retryAfterSeconds: 2,
    });
  });

  it("never returns a retry below one second", async () => {
    const now = new Date(WINDOW_START.getTime() + 901_000);
    const store = storeReturning(4, now);
    await expect(checkRateLimit({ store }, args)).resolves.toEqual({
      ok: false,
      retryAfterSeconds: 1,
    });
  });

  it("counts every call with the bucket, key and window", async () => {
    const store = storeReturning(1, WINDOW_START);
    await checkRateLimit({ store }, args);
    await checkRateLimit({ store }, args);

    expect(store.hit).toHaveBeenCalledTimes(2);
    expect(store.hit).toHaveBeenCalledWith("signup", KEY, 900);
  });
});

describe("SIGNUP_RATE_LIMIT", () => {
  it("is three attempts per fifteen minutes in the shared signup bucket", () => {
    expect(SIGNUP_RATE_LIMIT).toEqual({ bucket: "signup", limit: 3, windowSeconds: 900 });
  });
});

describe("retryMessage", () => {
  it("uses the singular for one minute", () => {
    expect(retryMessage(1)).toBe("Too many sign-up attempts. Try again in 1 minute.");
    expect(retryMessage(60)).toBe("Too many sign-up attempts. Try again in 1 minute.");
  });

  it("uses the plural for more than one minute", () => {
    expect(retryMessage(61)).toBe("Too many sign-up attempts. Try again in 2 minutes.");
    expect(retryMessage(900)).toBe("Too many sign-up attempts. Try again in 15 minutes.");
  });
});
