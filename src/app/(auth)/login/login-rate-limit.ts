const RATE_LIMIT_ERROR = /^rate_limited:(\d{1,6})$/;

/**
 * Server throws LoginError("rate_limited", "rate_limited:<seconds>") when an IP used up its
 * login attempts. Returns the message to show, or null for any other error.
 */
export function rateLimitMessageFromError(error: string | null | undefined): string | null {
  if (!error) return null;
  const match = RATE_LIMIT_ERROR.exec(error);
  if (!match) return null;
  const seconds = Number(match[1]);
  if (seconds < 1) return null;
  const minutes = Math.ceil(seconds / 60);
  return `Too many sign-in attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}
