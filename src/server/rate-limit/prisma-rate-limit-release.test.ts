import { afterEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({ $executeRaw: vi.fn() }));
vi.mock("@/server/db", () => ({ prisma: prismaMock }));

import { prismaRateLimitStore } from "./prisma-rate-limit-store";

const windowStart = new Date("2026-12-08T10:00:00.000Z");
const params = ["login", "abcdef0123456789", windowStart];

afterEach(() => {
  prismaMock.$executeRaw.mockReset();
});

function callAt(index: number) {
  const [strings, ...values] = prismaMock.$executeRaw.mock.calls[index] as [TemplateStringsArray, ...unknown[]];
  return { sql: strings.join("?"), values };
}

describe("prismaRateLimitStore.release", () => {
  it("decrements a row above 1 with one statement", async () => {
    prismaMock.$executeRaw.mockResolvedValueOnce(1);

    await prismaRateLimitStore.release("login", "abcdef0123456789", windowStart);

    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1);
    expect(callAt(0).sql).toContain("UPDATE rate_limit_counters");
    expect(callAt(0).sql).toContain("hit_count > 1");
    expect(callAt(0).values).toEqual(params);
  });

  it("deletes a row at 1 in a second statement when the decrement matched nothing", async () => {
    prismaMock.$executeRaw.mockResolvedValueOnce(0).mockResolvedValueOnce(1);

    await prismaRateLimitStore.release("login", "abcdef0123456789", windowStart);

    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(2);
    expect(callAt(1).sql).toContain("DELETE FROM rate_limit_counters");
    expect(callAt(1).sql).toContain("hit_count = 1");
    expect(callAt(1).values).toEqual(params);
  });

  it("tries a second pass when the row changed between the statements", async () => {
    prismaMock.$executeRaw.mockResolvedValueOnce(0).mockResolvedValueOnce(0).mockResolvedValueOnce(1);

    await prismaRateLimitStore.release("login", "abcdef0123456789", windowStart);

    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(3);
    expect(callAt(2).sql).toContain("UPDATE rate_limit_counters");
  });

  it("returns quietly after two empty passes (the row is already gone)", async () => {
    prismaMock.$executeRaw.mockResolvedValue(0);

    await expect(prismaRateLimitStore.release("login", "abcdef0123456789", windowStart)).resolves.toBeUndefined();

    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(4);
    expect(callAt(0).sql).toContain("UPDATE");
    expect(callAt(1).sql).toContain("DELETE");
    expect(callAt(2).sql).toContain("UPDATE");
    expect(callAt(3).sql).toContain("DELETE");
  });

  it("lets a database error reach the caller", async () => {
    prismaMock.$executeRaw.mockRejectedValue(new Error("db down"));
    await expect(prismaRateLimitStore.release("login", "abcdef0123456789", new Date())).rejects.toThrow("db down");
  });
});
