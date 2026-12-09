import { z } from "zod";

/**
 * The active-volunteer list query string (the route parses searchParams, so every
 * value arrives as text). The search and the paging are done in the database. A
 * blank name search is no search, so `q` becomes undefined after the trim.
 */
export const adminActiveVolunteersQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .max(100, "Use at most 100 characters")
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  page: z.coerce
    .number()
    .int("The page must be a whole number")
    .min(1, "Use page 1 or higher")
    .max(10000, "Use page 10000 or lower")
    .default(1),
  pageSize: z.coerce
    .number()
    .int("The page size must be a whole number")
    .min(1, "Use at least 1")
    .max(50, "Use at most 50")
    .default(10),
});
export type AdminActiveVolunteersQuery = z.infer<typeof adminActiveVolunteersQuerySchema>;

/**
 * One row of the active-volunteer list. Only these fields leave the server: never
 * the phone, email, address, documents or any other column of users.
 */
export type AdminActiveVolunteerItem = {
  volunteerId: string;
  fullName: string;
  availability: string | null;
};

/**
 * One page of the active-volunteer list. `page` is the page actually returned,
 * which can be lower than the requested one when the request ran past the end.
 */
export type AdminActiveVolunteersResponse = {
  volunteers: AdminActiveVolunteerItem[];
  total: number;
  page: number;
  pageSize: number;
};
