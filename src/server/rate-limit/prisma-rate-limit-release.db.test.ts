import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const dotenv = require("dotenv");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { existsSync, readFileSync } = require("node:fs");
  const hasLocalEnv = existsSync(".env.local");
  if (hasLocalEnv) process.loadEnvFile(".env.local");
  const localEnv = hasLocalEnv ? dotenv.parse(readFileSync(".env.local")) : {};
  const databaseUrl =
    localEnv.DIRECT_URL ||
    localEnv.DATABASE_URL ||
    process.env.DIRECT_URL ||
    process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Set DIRECT_URL or DATABASE_URL in .env.local or the CI environment");
  }
  process.env.DATABASE_URL = databaseUrl;
});

vi.mock("server-only", () => ({}));

import { prisma } from "@/server/db";
import { prismaRateLimitStore } from "@/server/rate-limit/prisma-rate-limit-store";

// Real database. The mocked release test pins the statements; this file proves the
// row lock really serializes a release behind another transaction on the same row.
const BUCKET = "zz_lock_test";
const windowStart = new Date("2026-12-09T00:00:00.000Z");
const usedKeys: string[] = [];

function newKey() {
  const key = randomUUID().replace(/-/g, "").slice(0, 16);
  usedKeys.push(key);
  return key;
}

async function seed(key: string, hitCount: number) {
  await prisma.$executeRaw`
    INSERT INTO rate_limit_counters (bucket, key_hash, window_start, hit_count)
    VALUES (${BUCKET}, ${key}, ${windowStart}::timestamptz, ${hitCount}::int)`;
}

async function countOf(key: string) {
  const rows = await prisma.$queryRaw<{ hit_count: number }[]>`
    SELECT hit_count FROM rate_limit_counters
    WHERE bucket = ${BUCKET} AND key_hash = ${key} AND window_start = ${windowStart}::timestamptz`;
  return rows[0]?.hit_count ?? null;
}

afterEach(async () => {
  for (const key of usedKeys.splice(0)) {
    await prisma.$executeRaw`DELETE FROM rate_limit_counters WHERE bucket = ${BUCKET} AND key_hash = ${key}`;
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("prismaRateLimitStore.release against a real database", () => {
  it("decrements a row above 1", async () => {
    const key = newKey();
    await seed(key, 3);

    await prismaRateLimitStore.release(BUCKET, key, windowStart);

    expect(await countOf(key)).toBe(2);
  });

  it("deletes a row at 1", async () => {
    const key = newKey();
    await seed(key, 1);

    await prismaRateLimitStore.release(BUCKET, key, windowStart);

    expect(await countOf(key)).toBeNull();
  });

  it("returns quietly when the row is missing", async () => {
    await expect(prismaRateLimitStore.release(BUCKET, newKey(), windowStart)).resolves.toBeUndefined();
  });

  it("waits for a lock held by another transaction, then acts on the current count", async () => {
    const key = newKey();
    await seed(key, 2);

    let signalLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      signalLocked = resolve;
    });
    let letGo!: () => void;
    const gate = new Promise<void>((resolve) => {
      letGo = resolve;
    });

    // Another attempt holds the row (count 2) and gives its own attempt back later.
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT hit_count FROM rate_limit_counters
        WHERE bucket = ${BUCKET} AND key_hash = ${key} AND window_start = ${windowStart}::timestamptz
        FOR UPDATE`;
      signalLocked();
      await gate;
      await tx.$executeRaw`
        UPDATE rate_limit_counters SET hit_count = hit_count - 1
        WHERE bucket = ${BUCKET} AND key_hash = ${key} AND window_start = ${windowStart}::timestamptz`;
    });
    await Promise.race([locked, holder]);

    let settled = false;
    const releasing = prismaRateLimitStore.release(BUCKET, key, windowStart).then(() => {
      settled = true;
    });

    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(settled).toBe(false);
    } finally {
      letGo();
    }

    await holder;
    await releasing;

    // The holder took the row from 2 to 1; the release waited, saw 1 and deleted it.
    expect(await countOf(key)).toBeNull();
  });
});
