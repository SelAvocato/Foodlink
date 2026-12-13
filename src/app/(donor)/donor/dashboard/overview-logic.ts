import { z } from "zod";
import { DonationStatus } from "@/contracts/enums";
import { pickupCountdown } from "@/app/(donor)/donor/donations/[id]/tracking-logic";
import { mapRow, statusLabel, type DonationListItemJson } from "../donations/donations-logic";

// A pickup is only worth a strip while it is close: at most one day away.
const STRIP_WINDOW_MS = 24 * 60 * 60 * 1000;

// Only an upcoming pickup can end: drafts, finished and exited donations never do.
const STRIP_STATUSES: readonly string[] = [
  DonationStatus.POSTED,
  DonationStatus.ACCEPTED,
  DonationStatus.ASSIGNED,
];

/** "Good morning" (0 to 11), "Good afternoon" (12 to 17), "Good evening" (18 to 23); otherwise "Hello". */
export function greetingFor(hour: number): string {
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return "Hello";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** The first word of the name, or null when there is no name to show. */
export function firstName(fullName: string | null | undefined): string | null {
  if (fullName === null || fullName === undefined) return null;
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return first === "" ? null : first;
}

type Candidate = {
  item: DonationListItemJson;
  pickupEnd: string;
  end: number;
};

/**
 * One line about the next pickup within 24 hours: the soonest end among POSTED,
 * ACCEPTED and ASSIGNED items. null when no item qualifies.
 */
export function pickupStrip(items: DonationListItemJson[], now: Date): string | null {
  const current = now.getTime();
  if (Number.isNaN(current)) return null;

  let soonest: Candidate | null = null;
  for (const item of items) {
    if (!STRIP_STATUSES.includes(item.status)) continue;
    const pickupEnd = item.pickupEnd;
    if (pickupEnd === null) continue;
    const end = Date.parse(pickupEnd);
    if (Number.isNaN(end)) continue;
    // The window must still be open and start within the next day (exactly 24 hours counts).
    if (end <= current || end > current + STRIP_WINDOW_MS) continue;
    if (soonest === null || end < soonest.end) soonest = { item, pickupEnd, end };
  }
  if (soonest === null) return null;

  const countdown = pickupCountdown(soonest.pickupEnd, now);
  if (countdown === null) return null;

  // The same code text as the table row, so the strip and the row never disagree.
  const code = mapRow(soonest.item).code;
  const text = `Pickup ends in ${countdown.replace(/^Ends in /, "")} for ${code}.`;
  return soonest.item.status === DonationStatus.ASSIGNED
    ? `${text} Keep the food safely stored until the volunteer arrives.`
    : text;
}

const profileBodySchema = z.looseObject({
  profile: z.looseObject({ fullName: z.string() }),
});

/**
 * The donor's first name from a GET /api/donor/profile body. null for a failed or
 * unexpected shape, so the greeting simply shows without a name.
 */
export function profileFirstName(body: unknown): string | null {
  const parsed = profileBodySchema.safeParse(body);
  return parsed.success ? firstName(parsed.data.profile.fullName) : null;
}

/** The five statuses an active donation moves through, in order. */
export const JOURNEY_STATUSES: readonly string[] = [
  DonationStatus.POSTED,
  DonationStatus.ACCEPTED,
  DonationStatus.ASSIGNED,
  DonationStatus.PICKED_UP,
  DonationStatus.DELIVERED,
];

/** The label of each journey step, taken from the shared status labels so they never disagree. */
export const JOURNEY_LABELS: readonly string[] = JOURNEY_STATUSES.map((status) => statusLabel(status));

/** Position (0 to 4) of a raw status in the journey, or null when it is not one of the five. */
export function journeyStep(status: string): number | null {
  const index = JOURNEY_STATUSES.indexOf(status);
  return index === -1 ? null : index;
}

const NEXT_STEP_LINES: Record<string, string> = {
  [DonationStatus.POSTED]: "Waiting for the organization to accept.",
  [DonationStatus.ACCEPTED]: "Waiting for a volunteer to be assigned.",
  [DonationStatus.ASSIGNED]: "A volunteer will pick this up.",
  [DonationStatus.PICKED_UP]: "On its way to the organization.",
  [DonationStatus.DELIVERED]: "Waiting for the distribution report.",
};

/** What happens next for a raw status, in plain words, or null outside the journey. */
export function nextStepLine(status: string): string | null {
  return NEXT_STEP_LINES[status] ?? null;
}

/**
 * The "Ends in ..." countdown for one row. Only POSTED, ACCEPTED and ASSIGNED can still
 * expire; null for every other status and when the pickup end is missing, unreadable or past.
 */
export function rowCountdown(item: DonationListItemJson, now: Date): string | null {
  if (!STRIP_STATUSES.includes(item.status)) return null;
  return pickupCountdown(item.pickupEnd, now);
}

const impactBodySchema = z.looseObject({
  totals: z.looseObject({
    portionsDonated: z.number().int().nonnegative(),
    peopleServed: z.number().int().nonnegative(),
  }),
});

export type ImpactTotals = {
  portionsDonated: number;
  peopleServed: number;
};

/**
 * The portions and people totals from a GET /api/donor/achievements body. null for a
 * failed or unexpected shape (missing, negative or non-whole numbers), so the slots
 * show dashes instead of a wrong number.
 */
export function parseImpactTotals(body: unknown): ImpactTotals | null {
  const parsed = impactBodySchema.safeParse(body);
  if (!parsed.success) return null;
  const { portionsDonated, peopleServed } = parsed.data.totals;
  return { portionsDonated, peopleServed };
}
