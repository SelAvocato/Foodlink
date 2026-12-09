import type { Prisma } from "@/generated/prisma/client";
import { escapeLikePattern } from "@/lib/like-pattern";
import type {
  AcceptedDonationsPage,
  AcceptedDonationsQuery,
  AcceptedDonationsStore,
} from "@/server/admin/accepted-donations";
import { prisma } from "@/server/db";

/**
 * Thin adapter: ACCEPTED, non-deleted donations whose pickup end is still in the
 * future (the expiry job runs every 15 minutes, so a row can briefly be past it),
 * ordered by soonest pickup end then id for a stable list. A name search matches
 * the food name or the donor name the row shows (the business name when present,
 * else the full name); the value is a bound parameter, and the characters \, % and
 * _ are escaped first (Prisma does not), so they match themselves. The count and
 * the page share one WHERE and run in one transaction, so the total always
 * describes the page that was read. The donor name is not computed here: both
 * donor columns come back and the service applies the fn_donation_report rule.
 */
export const prismaAcceptedDonationsStore: AcceptedDonationsStore = {
  async findAcceptedDonations(
    now: Date,
    { nameQuery, skip, take }: AcceptedDonationsQuery,
  ): Promise<AcceptedDonationsPage> {
    const where: Prisma.donationsWhereInput = {
      status: "ACCEPTED",
      deleted_at: null,
      pickup_end: { gt: now },
    };
    if (nameQuery !== undefined && nameQuery !== "") {
      const contains = escapeLikePattern(nameQuery);
      where.OR = [
        { food_name: { contains, mode: "insensitive" } },
        { users_donations_donor_idTousers: { business_name: { contains, mode: "insensitive" } } },
        {
          users_donations_donor_idTousers: {
            business_name: null,
            full_name: { contains, mode: "insensitive" },
          },
        },
      ];
    }

    const [total, donations] = await prisma.$transaction([
      prisma.donations.count({ where }),
      prisma.donations.findMany({
        where,
        orderBy: [{ pickup_end: "asc" }, { id: "asc" }],
        skip,
        take,
        select: {
          id: true,
          food_name: true,
          portions: true,
          status: true,
          pickup_end: true,
          deleted_at: true,
          users_donations_donor_idTousers: {
            select: { business_name: true, full_name: true },
          },
        },
      }),
    ]);

    return {
      total,
      rows: donations.map((donation) => ({
        donationId: donation.id,
        foodName: donation.food_name,
        portions: donation.portions,
        donorBusinessName: donation.users_donations_donor_idTousers.business_name,
        donorFullName: donation.users_donations_donor_idTousers.full_name,
        status: donation.status,
        pickupEnd: donation.pickup_end,
        deletedAt: donation.deleted_at,
      })),
    };
  },
};
