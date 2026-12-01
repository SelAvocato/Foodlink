/**
 * Escapes the characters that LIKE and ILIKE treat as special (\, % and _) with a
 * backslash, Postgres's default escape character, so a search value matches itself.
 * Prisma passes `contains` values through without escaping.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
