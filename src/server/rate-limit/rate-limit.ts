/** Shared by both public signup routes so donor and volunteer attempts count together. */
export const SIGNUP_RATE_LIMIT = { bucket: "signup", limit: 3, windowSeconds: 900 } as const;

export interface RateLimitStore {
  hit(
    bucket: string,
    keyHash: string,
    windowSeconds: number,
  ): Promise<{ count: number; windowStart: Date; now: Date }>;
}

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number };

/**
 * Counts every call. The store's `now` is authoritative so the retry time
 * matches the database clock that wrote the window.
 */
export async function checkRateLimit(
  deps: { store: RateLimitStore },
  args: { bucket: string; keyHash: string; limit: number; windowSeconds: number },
): Promise<RateLimitResult> {
  const { count, windowStart, now } = await deps.store.hit(
    args.bucket,
    args.keyHash,
    args.windowSeconds,
  );

  if (count <= args.limit) return { ok: true };

  const remainingMs = windowStart.getTime() + args.windowSeconds * 1_000 - now.getTime();
  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1_000)) };
}

export function retryMessage(retryAfterSeconds: number) {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Too many sign-up attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}
