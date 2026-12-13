import { z } from "zod";
import { nextStepLine } from "@/app/(donor)/donor/dashboard/overview-logic";
import { statusLabel } from "@/app/(donor)/donor/donations/donations-logic";

const ENDED_HEADLINES: Partial<Record<string, string>> = {
  REJECTED: "This donation was rejected at screening.",
  DECLINED: "The organization declined this donation.",
  REJECTED_AT_PICKUP: "The volunteer rejected this donation at pickup.",
  CANCELLED: "This donation was cancelled.",
  EXPIRED: "The pickup window passed.",
};

const UNUSABLE_LABELS: Partial<Record<string, string>> = {
  SPOILED_ON_ARRIVAL: "Spoiled on arrival",
  DAMAGED: "Damaged",
  OTHER: "Other",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** The one sentence at the top of the tracking page. */
export function trackingHeadline(status: string): string {
  if (status === "CLOSED") return "All portions are accounted for.";
  return ENDED_HEADLINES[status] ?? nextStepLine(status) ?? statusLabel(status);
}

/** Whether the food card shows details, a placeholder, or nothing. */
export function foodCardMode(status: string): "ready" | "waiting" | "hidden" {
  if (status === "DELIVERED" || status === "CLOSED") return "ready";
  return ENDED_HEADLINES[status] === undefined ? "waiting" : "hidden";
}

/** "2026-12-13" as "13 Dec 2026". A date only, so no time zone can shift it. */
export function formatDistributionDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const month = match === null ? undefined : MONTHS[Number(match[2]) - 1];
  if (match === null || month === undefined) return value;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

const count = z.number().int().nonnegative();

const sourceSchema = z.looseObject({
  distribution: z.looseObject({
    entries: z.array(
      z.looseObject({
        distributed_on: z.string(),
        place: z.string(),
        group_served: z.string(),
        people_served: count,
        portions_distributed: count,
      }),
    ),
    unusable: z.array(z.looseObject({ portions: count, reason: z.string() })),
  }),
  impact: z.looseObject({
    portions_donated: count,
    portions_distributed: count,
    portions_unusable: count,
    people_served: count,
  }),
});

export type WhereFoodWent = {
  donated: number;
  distributed: number;
  unusable: number;
  remaining: number;
  peopleServed: number;
  entries: { date: string; place: string; group: string; people: number; portions: number }[];
  unusableLines: string[];
};

/** The food card's data, or null when the report's distribution part is malformed. */
export function parseWhereFoodWent(report: unknown): WhereFoodWent | null {
  const parsed = sourceSchema.safeParse(report);
  if (!parsed.success) return null;
  const { distribution, impact } = parsed.data;
  return {
    donated: impact.portions_donated,
    distributed: impact.portions_distributed,
    unusable: impact.portions_unusable,
    remaining: Math.max(0, impact.portions_donated - impact.portions_distributed - impact.portions_unusable),
    peopleServed: impact.people_served,
    entries: distribution.entries.map((entry) => ({
      date: formatDistributionDate(entry.distributed_on),
      place: entry.place,
      group: entry.group_served,
      people: entry.people_served,
      portions: entry.portions_distributed,
    })),
    unusableLines: distribution.unusable.map(
      (item) =>
        `${item.portions} ${plural(item.portions, "portion", "portions")} unusable: ${UNUSABLE_LABELS[item.reason] ?? "Other"}`,
    ),
  };
}

/** The line under the headline, or null when there is nothing to add. */
export function statusNote(status: string, reason: string | null, went: WhereFoodWent | null): string | null {
  const text = reason?.trim() ?? "";
  if (text !== "") return `Reason: ${text}`;
  if (went === null) return null;
  if (status === "DELIVERED") {
    return `${went.distributed} of ${went.donated} ${plural(went.donated, "portion", "portions")} distributed so far.`;
  }
  if (status === "CLOSED") {
    return `${went.peopleServed} ${plural(went.peopleServed, "person", "people")} served.`;
  }
  return null;
}
