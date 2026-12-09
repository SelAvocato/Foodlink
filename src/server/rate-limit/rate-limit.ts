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

/** Login attempts per hashed IP. Failures count; a successful login gives its attempt back. */
export const LOGIN_RATE_LIMIT = { bucket: "login", limit: 3, windowSeconds: 900 } as const;

export interface ReleasableRateLimitStore extends RateLimitStore {
  /** Gives back one attempt in the exact window that hit() returned. Never takes a count below zero. */
  release(bucket: string, keyHash: string, windowStart: Date): Promise<void>;
}

export type AttemptReservation =
  | { ok: true; release: () => Promise<void> }
  | { ok: false; retryAfterSeconds: number };

/**
 * Counts the attempt first, so parallel requests cannot all pass a check
 * before any of them fails. The caller calls release() when the attempt succeeds.
 */
export async function reserveAttempt(
  deps: { store: ReleasableRateLimitStore },
  args: { bucket: string; keyHash: string; limit: number; windowSeconds: number },
): Promise<AttemptReservation> {
  const { count, windowStart, now } = await deps.store.hit(args.bucket, args.keyHash, args.windowSeconds);

  if (count <= args.limit) {
    return { ok: true, release: () => deps.store.release(args.bucket, args.keyHash, windowStart) };
  }

  const remainingMs = windowStart.getTime() + args.windowSeconds * 1_000 - now.getTime();
  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1_000)) };
}

export function retryMessage(retryAfterSeconds: number) {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Too many sign-up attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}
