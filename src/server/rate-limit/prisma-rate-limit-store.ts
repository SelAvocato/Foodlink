import { prisma } from "@/server/db";
import type { RateLimitStore } from "@/server/rate-limit/rate-limit";

type RateLimitRow = {
  hit_count: number;
  window_start: Date;
  db_now: Date;
};

/**
 * One upsert per hit. date_bin builds the fixed window from the database clock,
 * so every app instance counts into the same row.
 */
export const prismaRateLimitStore: RateLimitStore = {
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
};
