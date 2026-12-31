import { z } from "zod";
import type { DonorAchievementTotals } from "@/server/donor/donor-achievements";

export const REQUEST_TIMEOUT_MS = 10_000;

const achievementsBodySchema = z.looseObject({
  totals: z.looseObject({
    donationsCompleted: z.number().int().nonnegative(),
    portionsDonated: z.number().int().nonnegative(),
    peopleServed: z.number().int().nonnegative(),
  }),
});

/** The totals from a GET /api/donor/achievements body, or null for an unexpected shape. */
export function parseAchievementTotals(body: unknown): DonorAchievementTotals | null {
  const parsed = achievementsBodySchema.safeParse(body);
  if (!parsed.success) return null;
  const { donationsCompleted, portionsDonated, peopleServed } = parsed.data.totals;
  return { donationsCompleted, portionsDonated, peopleServed };
}
