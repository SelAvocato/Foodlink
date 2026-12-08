import { afterEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({ $executeRaw: vi.fn() }));
vi.mock("@/server/db", () => ({ prisma: prismaMock }));

import { prismaRateLimitStore } from "./prisma-rate-limit-store";

afterEach(() => {
  vi.clearAllMocks();
});

describe("prismaRateLimitStore.release", () => {
  it("sends one statement that decrements above 1 and deletes at 1, for the given window", async () => {
    prismaMock.$executeRaw.mockResolvedValue(1);
    const windowStart = new Date("2026-12-08T10:00:00.000Z");

    await prismaRateLimitStore.release("login", "abcdef0123456789", windowStart);

    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = prismaMock.$executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    const sql = strings.join("?");
    expect(sql).toContain("hit_count > 1");
    expect(sql).toContain("hit_count = 1");
    expect(sql).toContain("DELETE FROM rate_limit_counters");
    expect(values).toEqual(["login", "abcdef0123456789", windowStart, "login", "abcdef0123456789", windowStart]);
  });

  it("lets a database error reach the caller", async () => {
    prismaMock.$executeRaw.mockRejectedValue(new Error("db down"));
    await expect(prismaRateLimitStore.release("login", "abcdef0123456789", new Date())).rejects.toThrow("db down");
  });
});
