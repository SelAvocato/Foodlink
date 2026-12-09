import { z } from "zod";

/**
 * The accepted-donation list query string (the route parses searchParams, so every
 * value arrives as text). The search and the paging are done in the database. A
 * blank name search is no search, so `q` becomes undefined after the trim.
 */
export const adminAcceptedDonationsQuerySchema = z.strictObject({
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
export type AdminAcceptedDonationsQuery = z.infer<typeof adminAcceptedDonationsQuerySchema>;

/**
 * One row of the accepted-donation list. Only these fields leave the server: never
 * the donor's contact details, an address, the QR token or a storage key.
 * pickupEnd is non-null because the list only carries rows still inside the window.
 */
export type AdminAcceptedDonationItem = {
  donationId: string;
  foodName: string;
  portions: number;
  donorName: string;
  pickupEnd: Date;
};

/**
 * One page of the accepted-donation list. `page` is the page actually returned,
 * which can be lower than the requested one when the request ran past the end.
 */
export type AdminAcceptedDonationsResponse = {
  donations: AdminAcceptedDonationItem[];
  total: number;
  page: number;
  pageSize: number;
};
