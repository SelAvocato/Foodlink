import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock("@/server/db", () => ({ prisma: { $queryRaw: mocks.queryRaw } }));

import { prismaRateLimitStore } from "./prisma-rate-limit-store";

const KEY = "0123456789abcdef";
const WINDOW_START = new Date("2026-12-06T00:00:00.000Z");
const DB_NOW = new Date("2026-12-06T00:05:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
});

describe("prismaRateLimitStore.hit", () => {
  it("maps the returned row to count, windowStart and now", async () => {
    mocks.queryRaw.mockResolvedValue([
      { hit_count: 2, window_start: WINDOW_START, db_now: DB_NOW },
    ]);

    await expect(prismaRateLimitStore.hit("signup", KEY, 900)).resolves.toEqual({
      count: 2,
      windowStart: WINDOW_START,
      now: DB_NOW,
    });
  });

  it("binds bucket, key and window in one tagged query and upserts the count", async () => {
    mocks.queryRaw.mockResolvedValue([
      { hit_count: 1, window_start: WINDOW_START, db_now: DB_NOW },
    ]);

    await prismaRateLimitStore.hit("signup", KEY, 900);

    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = mocks.queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join(" ");
    expect(sql).toContain("INSERT INTO rate_limit_counters");
    expect(sql).toContain("date_bin(make_interval(secs => ");
    expect(sql).toContain("ON CONFLICT (bucket, key_hash, window_start) DO UPDATE");
    expect(sql).toContain("hit_count = rate_limit_counters.hit_count + 1");
    expect(sql).toContain("RETURNING hit_count, window_start, now() AS db_now");
    expect(values).toEqual(["signup", KEY, 900]);
  });

  it("throws when the upsert returns no row", async () => {
    mocks.queryRaw.mockResolvedValue([]);

    await expect(prismaRateLimitStore.hit("signup", KEY, 900)).rejects.toThrow(
      "Rate limit counter upsert returned no row",
    );
  });
});
