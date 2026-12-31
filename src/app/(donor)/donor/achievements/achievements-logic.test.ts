import { describe, expect, it } from "vitest";
import { parseAchievementTotals } from "./achievements-logic";

const body = {
  totals: { donationsCompleted: 12, portionsDonated: 340, peopleServed: 295 },
  earned: [],
  inProgress: [],
};

describe("parseAchievementTotals", () => {
  it("reads the totals from the achievements answer", () => {
    expect(parseAchievementTotals(body)).toEqual({
      donationsCompleted: 12,
      portionsDonated: 340,
      peopleServed: 295,
    });
  });

  it("keeps a real zero as zero", () => {
    const zeros = {
      ...body,
      totals: { donationsCompleted: 0, portionsDonated: 0, peopleServed: 0 },
    };
    expect(parseAchievementTotals(zeros)).toEqual({
      donationsCompleted: 0,
      portionsDonated: 0,
      peopleServed: 0,
    });
  });

  it("returns null when a total is missing", () => {
    expect(
      parseAchievementTotals({
        totals: { donationsCompleted: 12, portionsDonated: 340 },
      }),
    ).toBeNull();
    expect(parseAchievementTotals({ earned: [] })).toBeNull();
  });

  it("returns null for a negative total", () => {
    expect(
      parseAchievementTotals({
        totals: { donationsCompleted: 12, portionsDonated: -1, peopleServed: 295 },
      }),
    ).toBeNull();
  });

  it("returns null for a non-whole total", () => {
    expect(
      parseAchievementTotals({
        totals: { donationsCompleted: 12, portionsDonated: 340, peopleServed: 2.5 },
      }),
    ).toBeNull();
  });

  it("returns null for a body that is not an object", () => {
    expect(parseAchievementTotals(null)).toBeNull();
    expect(parseAchievementTotals("totals")).toBeNull();
    expect(parseAchievementTotals([])).toBeNull();
  });
});
