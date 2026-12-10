import { z } from "zod";

/** The only metrics a Donor badge can use (the database CHECK allows no others). */
const DONOR_METRICS = ["DONATIONS_COMPLETED", "PORTIONS_DONATED", "PEOPLE_SERVED"] as const;

export type DonorAchievementMetric = (typeof DONOR_METRICS)[number];

const countSchema = z.number().int().nonnegative();

const totalsRowSchema = z.object({
  donations_completed: countSchema,
  portions_donated: countSchema,
  people_served: countSchema,
});

const earnedRowSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
  awarded_at: z.date(),
});

const activeRowSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
  metric: z.enum(DONOR_METRICS),
  threshold: z.number().int().positive(),
});

export type DonorAchievementTotals = {
  donationsCompleted: number;
  portionsDonated: number;
  peopleServed: number;
};

export type DonorEarnedAchievement = {
  code: string;
  name: string;
  description: string | null;
  awardedAt: string;
};

export type DonorAchievementProgress = {
  code: string;
  name: string;
  description: string | null;
  metric: DonorAchievementMetric;
  threshold: number;
  current: number;
};

export type DonorAchievements = {
  totals: DonorAchievementTotals;
  earned: DonorEarnedAchievement[];
  inProgress: DonorAchievementProgress[];
};

export interface DonorAchievementsStore {
  /** The donor's row from v_donor_stats, or null when no donation is closed yet. */
  findTotals(userId: string): Promise<unknown>;
  /** Badges the donor holds, oldest award first (badge id breaks ties), active or not. */
  listEarned(userId: string): Promise<unknown[]>;
  /** Active Donor badges that have a threshold, in badge id order. */
  listActive(): Promise<unknown[]>;
}

function currentValue(totals: DonorAchievementTotals, metric: DonorAchievementMetric): number {
  switch (metric) {
    case "DONATIONS_COMPLETED":
      return totals.donationsCompleted;
    case "PORTIONS_DONATED":
      return totals.portionsDonated;
    case "PEOPLE_SERVED":
      return totals.peopleServed;
  }
}

/**
 * Read-only view of one Donor's achievements. It never awards anything: badges are
 * awarded only inside the DELIVERED -> CLOSED transaction, so a donor who already
 * passed a threshold without a badge shows up in inProgress with current at or above
 * threshold (current is not capped). A badge the donor earned stays in earned even
 * if it is deactivated later; a deactivated badge they never earned is not listed.
 * The user id is the session actor's, passed in by the route. A row that does not
 * match the schema means the SQL and this service disagree, which is a bug and
 * fails loudly as a 500; the error never carries the row.
 */
export async function getDonorAchievements(
  deps: { store: DonorAchievementsStore },
  input: { userId: string },
): Promise<DonorAchievements> {
  const totalsRow = await deps.store.findTotals(input.userId);
  let totals: DonorAchievementTotals = {
    donationsCompleted: 0,
    portionsDonated: 0,
    peopleServed: 0,
  };
  if (totalsRow !== null && totalsRow !== undefined) {
    const parsedTotals = totalsRowSchema.safeParse(totalsRow);
    if (!parsedTotals.success) {
      throw new Error("The donor totals row has an unexpected shape.");
    }
    totals = {
      donationsCompleted: parsedTotals.data.donations_completed,
      portionsDonated: parsedTotals.data.portions_donated,
      peopleServed: parsedTotals.data.people_served,
    };
  }

  const parsedEarned = z
    .array(earnedRowSchema)
    .safeParse(await deps.store.listEarned(input.userId));
  if (!parsedEarned.success) {
    throw new Error("An earned badge row has an unexpected shape.");
  }

  const parsedActive = z.array(activeRowSchema).safeParse(await deps.store.listActive());
  if (!parsedActive.success) {
    throw new Error("An active badge row has an unexpected shape.");
  }

  const earnedCodes = new Set(parsedEarned.data.map((row) => row.code));

  // Every output field is mapped explicitly, so no id or is_active can ride along.
  return {
    totals,
    earned: parsedEarned.data.map((row) => ({
      code: row.code,
      name: row.name,
      description: row.description,
      awardedAt: row.awarded_at.toISOString(),
    })),
    inProgress: parsedActive.data
      .filter((row) => !earnedCodes.has(row.code))
      .map((row) => ({
        code: row.code,
        name: row.name,
        description: row.description,
        metric: row.metric,
        threshold: row.threshold,
        current: currentValue(totals, row.metric),
      })),
  };
}
