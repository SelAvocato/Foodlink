/** Longest wait the signup limit can ask for (its window is 15 minutes). */
export const MAX_RETRY_MINUTES = 15;

/**
 * Turns the route's Retry-After header (seconds) into whole minutes, rounded up and kept
 * between 1 and 15. A missing, zero, negative or garbled header falls back to 15.
 */
export function retryAfterMinutes(header: string | null | undefined): number {
  const seconds = typeof header === "string" ? Number(header.trim()) : Number.NaN;
  if (!Number.isFinite(seconds) || seconds <= 0) return MAX_RETRY_MINUTES;
  return Math.min(MAX_RETRY_MINUTES, Math.max(1, Math.ceil(seconds / 60)));
}

/** Fixed browser-side text for a refused signup; server text is never shown as is. */
export function rateLimitMessage(minutes: number): string {
  return `Too many sign-up attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}
