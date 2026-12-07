import { describe, expect, it } from "vitest";
import type { AdminDonationQueueItem } from "@/contracts/admin-donation-queue";
import {
  DonationQueueChangedError,
  listAdminDonationQueue,
  type AdminDonationQueuePage,
  type AdminDonationQueueQuery,
  type AdminDonationQueueStore,
} from "@/server/admin/donation-queue";

const CATEGORIES = [
  { id: 1, name: "Bakery" },
  { id: 2, name: "Cooked meals" },
];

function row(n: number): AdminDonationQueueItem {
  const label = String(n).padStart(3, "0");
  const pickupEnd = new Date(Date.UTC(2099, 10, 10, 8) + n * 60_000);
  return {
    donationId: `id-${label}`,
    foodName: `Food ${label}`,
    category: "Cooked meals",
    portions: 10,
    donorName: "Test Bakery",
    donorType: "ESTABLISHMENT",
    pickupAddress: null,
    pickupStart: new Date(pickupEnd.getTime() - 60 * 60_000),
    pickupEnd,
    postedAt: new Date(pickupEnd.getTime() - 24 * 60 * 60_000),
  };
}

function fakeStore(all: AdminDonationQueueItem[]) {
  const calls: AdminDonationQueueQuery[] = [];
  const store: AdminDonationQueueStore = {
    async findDonationQueue(query): Promise<AdminDonationQueuePage> {
      calls.push(query);
      return {
        rows: all.slice(query.skip, query.skip + query.take),
        total: all.length,
        categories: CATEGORIES,
      };
    },
  };
  return { store, calls };
}

function scriptedStore(totals: number[]) {
  const calls: AdminDonationQueueQuery[] = [];
  const store: AdminDonationQueueStore = {
    async findDonationQueue(query): Promise<AdminDonationQueuePage> {
      calls.push(query);
      const total = totals[Math.min(calls.length - 1, totals.length - 1)] ?? 0;
      const count = Math.max(0, Math.min(query.take, total - query.skip));
      const rows = Array.from({ length: count }, (_, i) => row(query.skip + i + 1));
      return { rows, total, categories: CATEGORIES };
    },
  };
  return { store, calls };
}

describe("listAdminDonationQueue paging", () => {
  it("asks for the page window from page and pageSize and passes the total through", async () => {
    const { store, calls } = fakeStore(Array.from({ length: 25 }, (_, i) => row(i + 1)));

    const result = await listAdminDonationQueue(
      { store },
      { order: "asc", page: 2, pageSize: 5 },
    );

    expect(calls).toEqual([
      { foodCategoryId: null, nameQuery: undefined, order: "asc", skip: 5, take: 5 },
    ]);
    expect(result.total).toBe(25);
    expect(result.page).toBe(2);
    expect(result.pageSize).toBe(5);
    expect(result.donations.map((item) => item.donationId)).toEqual([
      "id-006",
      "id-007",
      "id-008",
      "id-009",
      "id-010",
    ]);
  });

  it("serves the last page when the requested page is past the end", async () => {
    const { store, calls } = fakeStore(Array.from({ length: 25 }, (_, i) => row(i + 1)));

    const result = await listAdminDonationQueue(
      { store },
      { order: "asc", page: 9, pageSize: 10 },
    );

    expect(result.page).toBe(3);
    expect(result.total).toBe(25);
    expect(result.donations).toHaveLength(5);
    expect(calls.map((call) => call.skip)).toEqual([80, 20]);
  });

  it("re-checks the page against the total of every read when the total shrinks", async () => {
    const { store, calls } = scriptedStore([21, 20, 20]);

    const result = await listAdminDonationQueue(
      { store },
      { order: "asc", page: 4, pageSize: 10 },
    );

    expect(calls.map((call) => call.skip)).toEqual([30, 20, 10]);
    expect(result.page).toBe(2);
    expect(result.total).toBe(20);
    expect(result.donations).toHaveLength(10);
    expect(result.categories).toEqual(CATEGORIES);
  });

  it("fails after three reads instead of reporting a page it did not read", async () => {
    const { store, calls } = scriptedStore([80, 60, 40]);

    await expect(
      listAdminDonationQueue({ store }, { order: "asc", page: 10, pageSize: 10 }),
    ).rejects.toBeInstanceOf(DonationQueueChangedError);
    expect(calls).toHaveLength(3);
  });

  it("passes the name search, the order and the category filter unchanged", async () => {
    const { store, calls } = fakeStore([row(1)]);

    await listAdminDonationQueue(
      { store },
      { q: "Maria", foodCategoryId: 3, order: "desc", page: 1, pageSize: 10 },
    );

    expect(calls[0]).toEqual({
      foodCategoryId: 3,
      nameQuery: "Maria",
      order: "desc",
      skip: 0,
      take: 10,
    });
  });

  it("treats a blank search as no search", async () => {
    const all = [row(1), row(2), row(3)];
    const calls: AdminDonationQueueQuery[] = [];
    const store: AdminDonationQueueStore = {
      async findDonationQueue(query): Promise<AdminDonationQueuePage> {
        calls.push(query);
        const nameQuery = query.nameQuery;
        // The store guards a blank name query the same way; the page must not narrow.
        const matches =
          nameQuery === undefined || nameQuery === ""
            ? all
            : all.filter((item) => item.foodName.includes(nameQuery));
        return {
          rows: matches.slice(query.skip, query.skip + query.take),
          total: matches.length,
          categories: CATEGORIES,
        };
      },
    };

    const result = await listAdminDonationQueue(
      { store },
      { q: "", order: "asc", page: 1, pageSize: 10 },
    );

    expect(calls[0]?.nameQuery).toBe("");
    expect(result.donations.map((item) => item.donationId)).toEqual([
      "id-001",
      "id-002",
      "id-003",
    ]);
    expect(result.total).toBe(3);
  });

  it("keeps the store's order and does not sort the page again", async () => {
    const rows = [row(3), row(1), row(2)];
    const store: AdminDonationQueueStore = {
      async findDonationQueue(): Promise<AdminDonationQueuePage> {
        return { rows, total: rows.length, categories: CATEGORIES };
      },
    };

    const result = await listAdminDonationQueue(
      { store },
      { order: "desc", page: 1, pageSize: 10 },
    );

    expect(result.donations.map((item) => item.donationId)).toEqual([
      "id-003",
      "id-001",
      "id-002",
    ]);
  });
});
