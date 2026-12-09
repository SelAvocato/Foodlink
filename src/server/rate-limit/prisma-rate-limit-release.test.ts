import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const txMock = vi.hoisted(() => ({ $queryRaw: vi.fn(), $executeRaw: vi.fn() }));
const prismaMock = vi.hoisted(() => ({ $transaction: vi.fn() }));
vi.mock("@/server/db", () => ({ prisma: prismaMock }));

import { prismaRateLimitStore } from "./prisma-rate-limit-store";

const windowStart = new Date("2026-12-08T10:00:00.000Z");
const params = ["login", "abcdef0123456789", windowStart];

beforeEach(() => {
  prismaMock.$transaction.mockImplementation(async (work: (tx: typeof txMock) => Promise<unknown>) => work(txMock));
});

afterEach(() => {
  prismaMock.$transaction.mockReset();
  txMock.$queryRaw.mockReset();
  txMock.$executeRaw.mockReset();
});

function sqlOf(mock: typeof txMock.$queryRaw, index = 0) {
  const [strings, ...values] = mock.mock.calls[index] as [TemplateStringsArray, ...unknown[]];
  return { sql: strings.join("?"), values };
}

// These tests use a mocked client, so they pin the statements and their order.
// They cannot prove the locking itself: prisma-rate-limit-release.db.test.ts does, against a real database.
describe("prismaRateLimitStore.release", () => {
  it("locks the row, then decrements it with one UPDATE when the count is above 1", async () => {
    txMock.$queryRaw.mockResolvedValueOnce([{ hit_count: 3 }]);
    txMock.$executeRaw.mockResolvedValueOnce(1);

    await prismaRateLimitStore.release("login", "abcdef0123456789", windowStart);

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(txMock.$queryRaw).toHaveBeenCalledTimes(1);
    expect(sqlOf(txMock.$queryRaw).sql).toContain("SELECT hit_count");
    expect(sqlOf(txMock.$queryRaw).sql).toContain("FOR UPDATE");
    expect(sqlOf(txMock.$queryRaw).values).toEqual(params);
    expect(txMock.$executeRaw).toHaveBeenCalledTimes(1);
    expect(sqlOf(txMock.$executeRaw).sql).toContain("UPDATE rate_limit_counters");
    expect(sqlOf(txMock.$executeRaw).sql).toContain("hit_count - 1");
    expect(sqlOf(txMock.$executeRaw).sql).not.toContain("DELETE");
    expect(sqlOf(txMock.$executeRaw).values).toEqual(params);
  });

  it("deletes the locked row when the count is 1", async () => {
    txMock.$queryRaw.mockResolvedValueOnce([{ hit_count: 1 }]);
    txMock.$executeRaw.mockResolvedValueOnce(1);

    await prismaRateLimitStore.release("login", "abcdef0123456789", windowStart);

    expect(txMock.$executeRaw).toHaveBeenCalledTimes(1);
    expect(sqlOf(txMock.$executeRaw).sql).toContain("DELETE FROM rate_limit_counters");
    expect(sqlOf(txMock.$executeRaw).sql).not.toContain("UPDATE");
    expect(sqlOf(txMock.$executeRaw).values).toEqual(params);
  });

  it("does nothing when the row is already gone", async () => {
    txMock.$queryRaw.mockResolvedValueOnce([]);

    await expect(prismaRateLimitStore.release("login", "abcdef0123456789", windowStart)).resolves.toBeUndefined();

    expect(txMock.$executeRaw).not.toHaveBeenCalled();
  });

  it("lets a database error from the lock query reach the caller and writes nothing", async () => {
    txMock.$queryRaw.mockRejectedValueOnce(new Error("db down"));

    await expect(prismaRateLimitStore.release("login", "abcdef0123456789", windowStart)).rejects.toThrow("db down");

    expect(txMock.$executeRaw).not.toHaveBeenCalled();
  });

  it("lets a database error from the write reach the caller", async () => {
    txMock.$queryRaw.mockResolvedValueOnce([{ hit_count: 1 }]);
    txMock.$executeRaw.mockRejectedValueOnce(new Error("write failed"));

    await expect(prismaRateLimitStore.release("login", "abcdef0123456789", windowStart)).rejects.toThrow("write failed");
  });
});
