import { describe, expect, it } from "vitest";
import type { DonorAchievementsStore } from "./donor-achievements";
import { getDonorAchievements } from "./donor-achievements";

const USER_ID = "donor-1";

class FakeDonorAchievementsStore implements DonorAchievementsStore {
  totals: unknown = null;
  earned: unknown[] = [];
  active: unknown[] = [];
  calls: string[] = [];

  async findTotals(userId: string): Promise<unknown> {
    this.calls.push(`findTotals:${userId}`);
    return this.totals;
  }

  async listEarned(userId: string): Promise<unknown[]> {
    this.calls.push(`listEarned:${userId}`);
    return this.earned;
  }

  async listActive(): Promise<unknown[]> {
    this.calls.push("listActive");
    return this.active;
  }
}

// Test fixtures only: these are not the organization's real badges or thresholds.
const TEN_DONATIONS = {
  code: "TEST_DONATIONS_10",
  name: "Test ten donations",
  description: "Ten completed donations",
  metric: "DONATIONS_COMPLETED",
  threshold: 10,
};
const FIFTY_DONATIONS = {
  code: "TEST_DONATIONS_50",
  name: "Test fifty donations",
  description: "Fifty completed donations",
  metric: "DONATIONS_COMPLETED",
  threshold: 50,
};
const HUNDRED_PORTIONS = {
  code: "TEST_PORTIONS_100",
  name: "Test hundred portions",
  description: null,
  metric: "PORTIONS_DONATED",
  threshold: 100,
};
const TWENTY_FIVE_PEOPLE = {
  code: "TEST_PEOPLE_25",
  name: "Test twenty-five people",
  description: "Twenty-five people served",
  metric: "PEOPLE_SERVED",
  threshold: 25,
};

function earnedRow(
  badge: { code: string; name: string; description: string | null },
  awardedAt: string,
) {
  return {
    code: badge.code,
    name: badge.name,
    description: badge.description,
    awarded_at: new Date(awardedAt),
  };
}

describe("getDonorAchievements", () => {
  it("answers zeros and empty lists for a donor with no closed donation and no badges", async () => {
    const store = new FakeDonorAchievementsStore();

    const result = await getDonorAchievements({ store }, { userId: USER_ID });

    expect(result).toEqual({
      totals: { donationsCompleted: 0, portionsDonated: 0, peopleServed: 0 },
      earned: [],
      inProgress: [],
    });
  });

  it("maps the totals, the earned badge and the progress toward each unearned badge", async () => {
    const store = new FakeDonorAchievementsStore();
    store.totals = { donations_completed: 12, portions_donated: 80, people_served: 30 };
    store.earned = [earnedRow(TEN_DONATIONS, "2026-12-01T03:00:00.000Z")];
    store.active = [TEN_DONATIONS, FIFTY_DONATIONS, HUNDRED_PORTIONS, TWENTY_FIVE_PEOPLE];

    const result = await getDonorAchievements({ store }, { userId: USER_ID });

    expect(result).toEqual({
      totals: { donationsCompleted: 12, portionsDonated: 80, peopleServed: 30 },
      earned: [
        {
          code: "TEST_DONATIONS_10",
          name: "Test ten donations",
          description: "Ten completed donations",
          awardedAt: "2026-12-01T03:00:00.000Z",
        },
      ],
      inProgress: [
        {
          code: "TEST_DONATIONS_50",
          name: "Test fifty donations",
          description: "Fifty completed donations",
          metric: "DONATIONS_COMPLETED",
          threshold: 50,
          current: 12,
        },
        {
          code: "TEST_PORTIONS_100",
          name: "Test hundred portions",
          description: null,
          metric: "PORTIONS_DONATED",
          threshold: 100,
          current: 80,
        },
        {
          code: "TEST_PEOPLE_25",
          name: "Test twenty-five people",
          description: "Twenty-five people served",
          metric: "PEOPLE_SERVED",
          threshold: 25,
          current: 30,
        },
      ],
    });
  });

  it("does not award or cap: a passed threshold without a badge shows current above threshold", async () => {
    const store = new FakeDonorAchievementsStore();
    store.totals = { donations_completed: 15, portions_donated: 0, people_served: 0 };
    store.active = [TEN_DONATIONS];

    const result = await getDonorAchievements({ store }, { userId: USER_ID });

    expect(result.earned).toEqual([]);
    expect(result.inProgress).toEqual([
      {
        code: "TEST_DONATIONS_10",
        name: "Test ten donations",
        description: "Ten completed donations",
        metric: "DONATIONS_COMPLETED",
        threshold: 10,
        current: 15,
      },
    ]);
  });

  it("keeps an earned badge in the list even when it is no longer active", async () => {
    const store = new FakeDonorAchievementsStore();
    store.totals = { donations_completed: 10, portions_donated: 0, people_served: 0 };
    store.earned = [earnedRow(TEN_DONATIONS, "2026-11-20T01:00:00.000Z")];
    store.active = [];

    const result = await getDonorAchievements({ store }, { userId: USER_ID });

    expect(result.earned.map((badge) => badge.code)).toEqual(["TEST_DONATIONS_10"]);
    expect(result.inProgress).toEqual([]);
  });

  it("keeps the order the store gives for earned and in-progress badges", async () => {
    const store = new FakeDonorAchievementsStore();
    store.earned = [
      earnedRow(HUNDRED_PORTIONS, "2026-11-01T00:00:00.000Z"),
      earnedRow(TEN_DONATIONS, "2026-11-02T00:00:00.000Z"),
    ];
    store.active = [TWENTY_FIVE_PEOPLE, FIFTY_DONATIONS];

    const result = await getDonorAchievements({ store }, { userId: USER_ID });

    expect(result.earned.map((badge) => badge.code)).toEqual([
      "TEST_PORTIONS_100",
      "TEST_DONATIONS_10",
    ]);
    expect(result.inProgress.map((badge) => badge.code)).toEqual([
      "TEST_PEOPLE_25",
      "TEST_DONATIONS_50",
    ]);
  });

  it("asks the store for the session donor's own rows only", async () => {
    const store = new FakeDonorAchievementsStore();

    await getDonorAchievements({ store }, { userId: USER_ID });

    expect(store.calls).toEqual(["findTotals:donor-1", "listEarned:donor-1", "listActive"]);
  });

  const BAD_ROWS: Array<[string, (store: FakeDonorAchievementsStore) => void]> = [
    [
      "a negative total",
      (store) => {
        store.totals = { donations_completed: -1, portions_donated: 0, people_served: 0 };
      },
    ],
    [
      "a total that is a string",
      (store) => {
        store.totals = { donations_completed: "3", portions_donated: 0, people_served: 0 };
      },
    ],
    [
      "an award time that is not a date",
      (store) => {
        store.earned = [{ ...earnedRow(TEN_DONATIONS, "2026-12-01T00:00:00.000Z"), awarded_at: "2026-12-01" }];
      },
    ],
    [
      "a Volunteer metric on a Donor badge",
      (store) => {
        store.active = [{ ...TEN_DONATIONS, metric: "TASKS_COMPLETED" }];
      },
    ],
    [
      "a threshold of zero",
      (store) => {
        store.active = [{ ...TEN_DONATIONS, threshold: 0 }];
      },
    ],
  ];

  it.each(BAD_ROWS)("fails loudly on %s", async (_label, arrange) => {
    const store = new FakeDonorAchievementsStore();
    arrange(store);

    await expect(getDonorAchievements({ store }, { userId: USER_ID })).rejects.toThrow(
      "unexpected shape",
    );
  });

  it("never puts a bad row's values in the error message", async () => {
    const store = new FakeDonorAchievementsStore();
    store.active = [{ ...TEN_DONATIONS, name: "SECRET-NAME", threshold: 0 }];

    const error = await getDonorAchievements({ store }, { userId: USER_ID }).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain("SECRET-NAME");
  });
});
