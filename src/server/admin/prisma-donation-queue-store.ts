import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { escapeLikePattern } from "@/lib/like-pattern";
import type {
  AdminDonationQueuePage,
  AdminDonationQueueQuery,
  AdminDonationQueueStore,
} from "@/server/admin/donation-queue";
import { prisma } from "@/server/db";

type QueueRow = {
  donation_id: string;
  food_name: string;
  category: string;
  portions: number;
  donor_name: string;
  donor_type: string;
  pickup_address: string | null;
  pickup_start: Date | null;
  pickup_end: Date | null;
  posted_at: Date | null;
};

type CountRow = { total: bigint };
type CategoryRow = { id: number; name: string };

const donorTypeSchema = z.enum(["ESTABLISHMENT", "INDIVIDUAL"]);

/**
 * Fixed fragments: the validated enum picks one, so no request text ever reaches the
 * ORDER BY clause. NULLS LAST keeps a row without a pickup end at the bottom in both
 * directions instead of flipping it to the top on desc.
 */
const ORDER_BY: Record<AdminDonationQueueQuery["order"], Prisma.Sql> = {
  asc: Prisma.sql`q.pickup_end ASC NULLS LAST, q.posted_at ASC NULLS LAST, q.donation_id ASC`,
  desc: Prisma.sql`q.pickup_end DESC NULLS LAST, q.posted_at DESC NULLS LAST, q.donation_id DESC`,
};

/**
 * Thin adapter over fn_admin_donation_queue: the function filters (POSTED, not deleted,
 * pickup_end still in the future) and joins the category, donor and pickup address.
 * The search, the order, the page and the count all run over the function's output, so
 * one WHERE describes both the page and the total. The search value is a bound
 * parameter and the characters \, % and _ are escaped first (Postgres's default LIKE
 * escape is the backslash), so they match themselves. The count and the page share one
 * transaction, so the total always describes the page that was read. The categories
 * query ignores the search and the category filter on purpose: the select must keep
 * every category that has a donation in the queue.
 */
export const prismaDonationQueueStore: AdminDonationQueueStore = {
  async findDonationQueue({
    foodCategoryId,
    nameQuery,
    order,
    skip,
    take,
  }: AdminDonationQueueQuery): Promise<AdminDonationQueuePage> {
    const search =
      nameQuery === undefined || nameQuery === "" ? null : escapeLikePattern(nameQuery);

    const where = Prisma.sql`
      FROM fn_admin_donation_queue(${foodCategoryId}::smallint) q
      WHERE (
        ${search}::text IS NULL
        OR q.food_name ILIKE '%' || ${search} || '%'
        OR q.donor_name ILIKE '%' || ${search} || '%'
      )`;

    const [counts, rows, categories] = await prisma.$transaction([
      prisma.$queryRaw<CountRow[]>(Prisma.sql`SELECT count(*) AS total ${where}`),
      prisma.$queryRaw<QueueRow[]>(Prisma.sql`
        SELECT q.donation_id, q.food_name, q.category, q.portions, q.donor_name,
               q.donor_type::text AS donor_type, q.pickup_address,
               q.pickup_start, q.pickup_end, q.posted_at
        ${where}
        ORDER BY ${ORDER_BY[order]}
        LIMIT ${take}
        OFFSET ${skip}`),
      prisma.$queryRaw<CategoryRow[]>(Prisma.sql`
        SELECT c.id, c.name
        FROM food_categories c
        WHERE c.name IN (SELECT DISTINCT category FROM fn_admin_donation_queue(NULL))
        ORDER BY c.name`),
    ]);

    return {
      // count(*) arrives as bigint through the driver adapter.
      total: Number(counts[0]?.total ?? 0),
      rows: rows.map((row) => ({
        donationId: row.donation_id,
        foodName: row.food_name,
        category: row.category,
        portions: row.portions,
        donorName: row.donor_name,
        donorType: donorTypeSchema.parse(row.donor_type),
        pickupAddress: row.pickup_address,
        pickupStart: row.pickup_start,
        pickupEnd: row.pickup_end,
        postedAt: row.posted_at,
      })),
      categories,
    };
  },
};
