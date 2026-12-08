import { describe, expect, it, vi } from "vitest";
import { LOGIN_RATE_LIMIT, reserveAttempt, type ReleasableRateLimitStore } from "./rate-limit";

const windowStart = new Date("2026-12-08T10:00:00.000Z");
const args = { bucket: "login", keyHash: "abcdef0123456789", limit: 3, windowSeconds: 900 };

function fakeStore(counts: number[], nowMs = windowStart.getTime() + 60_000) {
  const hit = vi.fn();
  for (const count of counts) {
    hit.mockResolvedValueOnce({ count, windowStart, now: new Date(nowMs) });
  }
  const release = vi.fn().mockResolvedValue(undefined);
  return { store: { hit, release } as ReleasableRateLimitStore, hit, release };
}

describe("LOGIN_RATE_LIMIT", () => {
  it("is 3 attempts per 15 minutes in the login bucket", () => {
    expect(LOGIN_RATE_LIMIT).toEqual({ bucket: "login", limit: 3, windowSeconds: 900 });
  });
});

describe("reserveAttempt", () => {
  it("allows attempts 1 to 3 and gives back the exact window on release", async () => {
    const { store, release } = fakeStore([1, 2, 3]);
    for (let i = 0; i < 3; i += 1) {
      const result = await reserveAttempt({ store }, args);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(release).toHaveBeenCalledTimes(i);
      await result.release();
      expect(release).toHaveBeenLastCalledWith("login", "abcdef0123456789", windowStart);
    }
    expect(release).toHaveBeenCalledTimes(3);
  });

  it("blocks the 4th attempt with the time left in the window and offers no release", async () => {
    const { store, release } = fakeStore([4]);
    const result = await reserveAttempt({ store }, args);
    expect(result).toEqual({ ok: false, retryAfterSeconds: 840 });
    expect(release).not.toHaveBeenCalled();
  });

  it("never answers a wait shorter than 1 second", async () => {
    const { store } = fakeStore([5], windowStart.getTime() + 900_000);
    expect(await reserveAttempt({ store }, args)).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it("fails closed when the store throws", async () => {
    const { store, hit } = fakeStore([]);
    hit.mockRejectedValue(new Error("db down"));
    await expect(reserveAttempt({ store }, args)).rejects.toThrow("db down");
  });

  it("lets the caller see a failed release", async () => {
    const { store, release } = fakeStore([1]);
    release.mockRejectedValue(new Error("release failed"));
    const result = await reserveAttempt({ store }, args);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await expect(result.release()).rejects.toThrow("release failed");
  });
});
