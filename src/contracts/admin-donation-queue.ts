import { z } from "zod";
import type { DonorType } from "./enums";

/**
 * The queue query string (the route parses searchParams, so every value arrives as text).
 * The search, the sort and the paging are done in the database. A blank search is no
 * search, so `q` becomes undefined after the trim. food_categories.id is a smallint
 * identity, so a valid id is 1..32767.
 */
export const adminDonationQueueQuerySchema = z.strictObject({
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
  order: z.enum(["asc", "desc"]).default("asc"),
  foodCategoryId: z.coerce
    .number()
    .int("The food category id must be a whole number")
    .min(1, "The food category id must be positive")
    .max(32767, "The food category id is out of range")
    .optional(),
});
export type AdminDonationQueueQuery = z.infer<typeof adminDonationQueueQuerySchema>;

/**
 * One row of the Admin donation queue. Only these fields leave the server: never the donor's
 * email, phone or user id, never an address id, the QR token or a storage key.
 * The times are declared nullable because fn_admin_donation_queue types them so; the POSTED
 * fields CHECK in 001_schema.sql keeps posted_at, pickup_start and pickup_end set in practice.
 */
export type AdminDonationQueueItem = {
  donationId: string;
  foodName: string;
  category: string;
  portions: number;
  donorName: string;
  donorType: DonorType;
  pickupAddress: string | null;
  pickupStart: Date | null;
  pickupEnd: Date | null;
  postedAt: Date | null;
};

/**
 * One page of the queue. `page` is the page actually returned, which can be lower than
 * the requested one when the request ran past the end. The categories are the ones with
 * a donation in the whole queue, so a category filter never empties the select.
 */
export type AdminDonationQueueResponse = {
  donations: AdminDonationQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  categories: { id: number; name: string }[];
};
