import type { DonorAchievementsStore } from "@/server/donor/donor-achievements";
import { prisma } from "@/server/db";

type TotalsRow = {
  donations_completed: bigint | number | null;
  portions_donated: bigint | number | null;
  people_served: bigint | number | null;
};

/**
 * Thin read-only adapter: tagged-template SQL with bound parameters only, no writes.
 * Totals come from v_donor_stats (counts are bigint, converted here). The earned list
 * keeps Donor badges only and does not filter on is_active, so a badge stays listed
 * after it is deactivated; the active list keeps only active Donor badges that have a
 * threshold. Neither projection names a badge id.
 */
export const prismaDonorAchievementsStore: DonorAchievementsStore = {
  async findTotals(userId) {
    const rows = await prisma.$queryRaw<TotalsRow[]>`
      SELECT donations_completed, portions_donated, people_served
      FROM v_donor_stats
      WHERE user_id = ${userId}::uuid`;
    const row = rows[0];
    if (!row) return null;

    return {
      donations_completed: Number(row.donations_completed ?? 0),
      portions_donated: Number(row.portions_donated ?? 0),
      people_served: Number(row.people_served ?? 0),
    };
  },

  async listEarned(userId) {
    return prisma.$queryRaw<unknown[]>`
      SELECT a.code, a.name, a.description, ua.awarded_at
      FROM user_achievements ua
      JOIN achievements a ON a.id = ua.achievement_id
      WHERE ua.user_id = ${userId}::uuid AND a.role = 'DONOR'
      ORDER BY ua.awarded_at, a.id`;
  },

  async listActive() {
    return prisma.$queryRaw<unknown[]>`
      SELECT a.code, a.name, a.description, a.metric::text AS metric, a.threshold
      FROM achievements a
      WHERE a.role = 'DONOR' AND a.is_active AND a.threshold IS NOT NULL
      ORDER BY a.id`;
  },
};
