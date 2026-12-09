import type { Prisma } from "@/generated/prisma/client";
import { escapeLikePattern } from "@/lib/like-pattern";
import type {
  ActiveVolunteersPage,
  ActiveVolunteersQuery,
  ActiveVolunteersStore,
} from "@/server/admin/active-volunteers";
import { prisma } from "@/server/db";

/**
 * Thin adapter: the same conditions transitionDonation uses before an assignment
 * (role VOLUNTEER, status ACTIVE, not soft-deleted), ordered by full name then id
 * so the list has a stable order. A name search narrows the same filter with a
 * case-insensitive substring on full_name; the value is a bound parameter, and
 * the characters \, % and _ are escaped first (Prisma does not), so they match
 * themselves. The count and the page share one WHERE and
 * run in one transaction, so the total always describes the page that was read.
 * Only the list columns are selected.
 */
export const prismaActiveVolunteersStore: ActiveVolunteersStore = {
  async findActiveVolunteers({
    nameQuery,
    skip,
    take,
  }: ActiveVolunteersQuery): Promise<ActiveVolunteersPage> {
    const where: Prisma.usersWhereInput = {
      role: "VOLUNTEER",
      status: "ACTIVE",
      deleted_at: null,
    };
    if (nameQuery !== undefined && nameQuery !== "") {
      where.full_name = { contains: escapeLikePattern(nameQuery), mode: "insensitive" };
    }

    const [total, users] = await prisma.$transaction([
      prisma.users.count({ where }),
      prisma.users.findMany({
        where,
        orderBy: [{ full_name: "asc" }, { id: "asc" }],
        skip,
        take,
        select: {
          id: true,
          full_name: true,
          availability: true,
          role: true,
          status: true,
          deleted_at: true,
        },
      }),
    ]);

    return {
      total,
      rows: users.map((user) => ({
        id: user.id,
        fullName: user.full_name,
        availability: user.availability,
        role: user.role,
        status: user.status,
        deletedAt: user.deleted_at,
      })),
    };
  },
};
