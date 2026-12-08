import { prisma } from "@/server/db";
import type { ReleasableRateLimitStore } from "@/server/rate-limit/rate-limit";

type RateLimitRow = {
  hit_count: number;
  window_start: Date;
  db_now: Date;
};

/**
 * One upsert per hit. date_bin builds the fixed window from the database clock,
 * so every app instance counts into the same row.
 */
export const prismaRateLimitStore: ReleasableRateLimitStore = {
  async hit(bucket, keyHash, windowSeconds) {
    const rows = await prisma.$queryRaw<RateLimitRow[]>`
      INSERT INTO rate_limit_counters (bucket, key_hash, window_start)
      VALUES (${bucket}, ${keyHash}, date_bin(make_interval(secs => ${windowSeconds}::int), now(), timestamptz 'epoch'))
      ON CONFLICT (bucket, key_hash, window_start) DO UPDATE SET hit_count = rate_limit_counters.hit_count + 1
      RETURNING hit_count, window_start, now() AS db_now`;

    const row = rows[0];
    if (!row) {
      throw new Error("Rate limit counter upsert returned no row");
    }

    return { count: row.hit_count, windowStart: row.window_start, now: row.db_now };
  },

  async release(bucket, keyHash, windowStart) {
    // One statement, two disjoint branches: CHECK (hit_count > 0) forbids
    // decrementing a row from 1, so that row is deleted instead.
    await prisma.$executeRaw`
      WITH decremented AS (
        UPDATE rate_limit_counters SET hit_count = hit_count - 1
        WHERE bucket = ${bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart}::timestamptz AND hit_count > 1
        RETURNING 1)
      DELETE FROM rate_limit_counters
      WHERE bucket = ${bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart}::timestamptz AND hit_count = 1`;
  },
};
