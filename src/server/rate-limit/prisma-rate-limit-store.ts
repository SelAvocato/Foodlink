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
    // CHECK (hit_count > 0) forbids decrementing a row from 1, so that row is
    // deleted instead. The row is locked FOR UPDATE before the choice is made and
    // the lock lasts until the change commits, so two releases (or a release and
    // a new hit) on the same row cannot act on a stale count. Separate autocommit
    // statements could not promise that: with several parallel attempts the row
    // can move between the UPDATE and the DELETE and leave one attempt counted.
    await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ hit_count: number }[]>`
        SELECT hit_count FROM rate_limit_counters
        WHERE bucket = ${bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart}::timestamptz
        FOR UPDATE`;
      const row = rows[0];
      if (!row) return;

      if (row.hit_count > 1) {
        await tx.$executeRaw`
          UPDATE rate_limit_counters SET hit_count = hit_count - 1
          WHERE bucket = ${bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart}::timestamptz`;
        return;
      }

      await tx.$executeRaw`
        DELETE FROM rate_limit_counters
        WHERE bucket = ${bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart}::timestamptz`;
    });
  },
};
