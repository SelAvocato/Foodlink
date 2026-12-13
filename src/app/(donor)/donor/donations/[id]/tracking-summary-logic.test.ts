import { describe, expect, it } from "vitest";
import {
  foodCardMode,
  formatDistributionDate,
  parseWhereFoodWent,
  statusNote,
  trackingHeadline,
} from "./tracking-summary-logic";

function report(unusableReason = "DAMAGED", distributed = 25) {
  return {
    distribution: {
      entries: [
        {
          distributed_on: "2026-12-13",
          place: "Barangay hall",
          group_served: "Senior citizens",
          people_served: 30,
          portions_distributed: distributed,
        },
      ],
      unusable: [{ portions: 3, reason: unusableReason }],
    },
    impact: {
      portions_donated: 40,
      portions_distributed: distributed,
      portions_unusable: 3,
      people_served: 30,
    },
  };
}

describe("tracking summary", () => {
  it("writes a sentence for each ended status and for closed", () => {
    expect(trackingHeadline("REJECTED")).toBe("This donation was rejected at screening.");
    expect(trackingHeadline("DECLINED")).toBe("The organization declined this donation.");
    expect(trackingHeadline("REJECTED_AT_PICKUP")).toBe("The volunteer rejected this donation at pickup.");
    expect(trackingHeadline("CANCELLED")).toBe("This donation was cancelled.");
    expect(trackingHeadline("EXPIRED")).toBe("The pickup window passed.");
    expect(trackingHeadline("CLOSED")).toBe("All portions are accounted for.");
  });

  it("reuses the dashboard wording while the donation is moving", () => {
    expect(trackingHeadline("ASSIGNED")).toBe("A volunteer will pick this up.");
  });

  it("shows details after delivery, a placeholder before, nothing after an exit", () => {
    expect(foodCardMode("DELIVERED")).toBe("ready");
    expect(foodCardMode("CLOSED")).toBe("ready");
    expect(foodCardMode("POSTED")).toBe("waiting");
    expect(foodCardMode("CANCELLED")).toBe("hidden");
    expect(foodCardMode("EXPIRED")).toBe("hidden");
  });

  it("reads totals, entries and unusable portions", () => {
    expect(parseWhereFoodWent(report())).toEqual({
      donated: 40,
      distributed: 25,
      unusable: 3,
      remaining: 12,
      peopleServed: 30,
      entries: [{ date: "13 Dec 2026", place: "Barangay hall", group: "Senior citizens", people: 30, portions: 25 }],
      unusableLines: ["3 portions unusable: Damaged"],
    });
  });

  it("never shows a database code or a negative remainder", () => {
    expect(parseWhereFoodWent(report("NEW_CODE"))?.unusableLines).toEqual(["3 portions unusable: Other"]);
    expect(parseWhereFoodWent(report("DAMAGED", 50))?.remaining).toBe(0);
  });

  it("returns null for a malformed report", () => {
    expect(parseWhereFoodWent(report("DAMAGED", -1))).toBeNull();
    expect(parseWhereFoodWent({ distribution: { entries: [] } })).toBeNull();
    expect(parseWhereFoodWent(null)).toBeNull();
  });

  it("writes the line under the sentence", () => {
    const went = parseWhereFoodWent(report());
    expect(statusNote("DECLINED", " Too late to collect ", went)).toBe("Reason: Too late to collect");
    expect(statusNote("DELIVERED", null, went)).toBe("25 of 40 portions distributed so far.");
    expect(statusNote("CLOSED", null, went)).toBe("30 people served.");
    expect(statusNote("POSTED", null, went)).toBeNull();
    expect(statusNote("CLOSED", null, null)).toBeNull();
  });

  it("formats a date without moving it", () => {
    expect(formatDistributionDate("2026-12-01")).toBe("1 Dec 2026");
    expect(formatDistributionDate("soon")).toBe("soon");
  });
});
