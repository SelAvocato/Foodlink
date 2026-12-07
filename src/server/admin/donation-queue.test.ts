import { describe, expect, it } from "vitest";
import type { AdminDonationQueueItem } from "@/contracts/admin-donation-queue";
import {
  DonationQueueChangedError,
  listAdminDonationQueue,
  type AdminDonationQueuePage,
  type AdminDonationQueueQuery,
  type AdminDonationQueueStore,
} from "./donation-queue";

const CATEGORIES = [
  { id: 1, name: "Bakery" },
  { id: 2, name: "Cooked meals" },
];

class FakeQueueStore implements AdminDonationQueueStore {
  rows: AdminDonationQueueItem[] = [];
  calls: AdminDonationQueueQuery[] = [];

  async findDonationQueue(query: AdminDonationQueueQuery): Promise<AdminDonationQueuePage> {
    this.calls.push(query);
    // Slice like the store does, so the page window is observable.
    return {
      rows: this.rows.slice(query.skip, query.skip + query.take),
      total: this.rows.length,
      categories: CATEGORIES,
    };
  }
}

function row(overrides: Partial<AdminDonationQueueItem> = {}): AdminDonationQueueItem {
  return {
    donationId: "11111111-1111-4111-8111-111111111111",
    foodName: "Chicken adobo",
    category: "Cooked meals",
    portions: 25,
    donorName: "Test Bakery",
    donorType: "ESTABLISHMENT",
    pickupAddress: "12 Mabini St, Quezon City",
    pickupStart: new Date("2026-11-10T08:00:00.000Z"),
    pickupEnd: new Date("2026-11-10T10:00:00.000Z"),
    postedAt: new Date("2026-11-09T08:00:00.000Z"),
    ...overrides,
  };
}

function baseInput(overrides: Partial<{ page: number; pageSize: number }> = {}) {
  return { order: "asc" as const, page: 1, pageSize: 10, ...overrides };
}

describe("listAdminDonationQueue", () => {
  it("keeps the store's order instead of sorting again", async () => {
    const store = new FakeQueueStore();
    store.rows = [
      row({ donationId: "third", pickupEnd: new Date("2026-11-12T10:00:00.000Z") }),
      row({ donationId: "first", pickupEnd: new Date("2026-11-10T10:00:00.000Z") }),
      row({ donationId: "second", pickupEnd: new Date("2026-11-11T10:00:00.000Z") }),
    ];

    const { donations } = await listAdminDonationQueue({ store }, baseInput({ pageSize: 50 }));

    expect(donations.map((item) => item.donationId)).toEqual(["third", "first", "second"]);
  });

  it("passes the search, order, category filter and page window to the store", async () => {
    const store = new FakeQueueStore();
    store.rows = Array.from({ length: 30 }, (_, i) => row({ donationId: `d${i + 1}` }));

    await listAdminDonationQueue(
      { store },
      { q: "Maria", foodCategoryId: 3, order: "desc", page: 2, pageSize: 10 },
    );
    await listAdminDonationQueue({ store }, baseInput({ page: 1, pageSize: 7 }));

    expect(store.calls).toEqual([
      { foodCategoryId: 3, nameQuery: "Maria", order: "desc", skip: 10, take: 10 },
      { foodCategoryId: null, nameQuery: undefined, order: "asc", skip: 0, take: 7 },
    ]);
  });

  it("trims rows the store returns beyond the page size", async () => {
    const store: AdminDonationQueueStore = {
      async findDonationQueue(): Promise<AdminDonationQueuePage> {
        return {
          rows: [row({ donationId: "a" }), row({ donationId: "b" }), row({ donationId: "c" })],
          total: 3,
          categories: CATEGORIES,
        };
      },
    };

    const result = await listAdminDonationQueue({ store }, baseInput({ pageSize: 2 }));

    expect(result.donations.map((item) => item.donationId)).toEqual(["a", "b"]);
    expect(result.total).toBe(3);
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(2);
  });

  it("maps an empty pickup address to null and keeps a real one", async () => {
    const store = new FakeQueueStore();
    store.rows = [
      row({ donationId: "no-address", pickupAddress: "" }),
      row({ donationId: "null-address", pickupAddress: null }),
      row({ donationId: "real-address", pickupAddress: "12 Mabini St, Quezon City" }),
    ];

    const { donations } = await listAdminDonationQueue({ store }, baseInput());

    expect(donations.map((item) => item.pickupAddress)).toEqual([
      null,
      null,
      "12 Mabini St, Quezon City",
    ]);
  });

  it("builds each item from an allow-list, so extra store fields never leak", async () => {
    const store = new FakeQueueStore();
    const leaky = Object.assign(row(), {
      donorEmail: "donor@example.com",
      donorPhone: "+639170000000",
      donorUserId: "donor-user-id",
      addressId: "address-id",
      qrToken: "qr-token-value",
      storageKey: "food-photos/secret.jpg",
    });
    store.rows = [leaky];

    const { donations } = await listAdminDonationQueue({ store }, baseInput());

    expect(Object.keys(donations[0] ?? {}).sort()).toEqual([
      "category",
      "donationId",
      "donorName",
      "donorType",
      "foodName",
      "pickupAddress",
      "pickupEnd",
      "pickupStart",
      "portions",
      "postedAt",
    ]);
    const serialized = JSON.stringify(donations);
    for (const leaked of ["donor@example.com", "+639170000000", "donor-user-id", "address-id", "qr-token-value", "secret.jpg"]) {
      expect(serialized).not.toContain(leaked);
    }
  });

  it("passes the categories through", async () => {
    const store = new FakeQueueStore();
    store.rows = [row()];

    const result = await listAdminDonationQueue({ store }, baseInput());

    expect(result.categories).toEqual(CATEGORIES);
  });

  it("returns an empty page with total 0 and page 1 when the store has nothing", async () => {
    const store = new FakeQueueStore();

    expect(await listAdminDonationQueue({ store }, baseInput())).toEqual({
      donations: [],
      total: 0,
      page: 1,
      pageSize: 10,
      categories: CATEGORIES,
    });
  });

  it("serves the last page when the requested page is past the end", async () => {
    const store = new FakeQueueStore();
    store.rows = Array.from({ length: 25 }, (_, i) => row({ donationId: `d${i + 1}` }));

    const result = await listAdminDonationQueue(
      { store },
      baseInput({ page: 9, pageSize: 10 }),
    );

    expect(result.page).toBe(3);
    expect(result.total).toBe(25);
    expect(result.donations).toHaveLength(5);
    expect(store.calls.map((call) => call.skip)).toEqual([80, 20]);
  });

  it("fails after three reads instead of reporting a page it did not read", async () => {
    const calls: AdminDonationQueueQuery[] = [];
    const totals = [80, 60, 40];
    const store: AdminDonationQueueStore = {
      async findDonationQueue(query): Promise<AdminDonationQueuePage> {
        calls.push(query);
        return {
          rows: [],
          total: totals[Math.min(calls.length - 1, totals.length - 1)] ?? 0,
          categories: CATEGORIES,
        };
      },
    };

    await expect(
      listAdminDonationQueue({ store }, baseInput({ page: 10, pageSize: 10 })),
    ).rejects.toBeInstanceOf(DonationQueueChangedError);
    expect(calls).toHaveLength(3);
  });
});
