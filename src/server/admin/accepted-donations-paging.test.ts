import { describe, expect, it } from "vitest";
import type {
  AcceptedDonationRow,
  AcceptedDonationsPage,
  AcceptedDonationsQuery,
  AcceptedDonationsStore,
} from "@/server/admin/accepted-donations";
import {
  AcceptedDonationsChangedError,
  listAcceptedDonations,
} from "@/server/admin/accepted-donations";

const NOW = new Date("2099-11-10T08:00:00.000Z");

function row(n: number): AcceptedDonationRow {
  const label = String(n).padStart(3, "0");
  return {
    donationId: `id-${label}`,
    foodName: `Food ${label}`,
    portions: 10,
    donorBusinessName: "Test Bakery",
    donorFullName: "Test Donor",
    status: "ACCEPTED",
    pickupEnd: new Date(NOW.getTime() + n * 60_000),
    deletedAt: null,
  };
}

function fakeStore(all: AcceptedDonationRow[]) {
  const calls: { now: Date; query: AcceptedDonationsQuery }[] = [];
  const store: AcceptedDonationsStore = {
    async findAcceptedDonations(now, query): Promise<AcceptedDonationsPage> {
      calls.push({ now, query });
      return { rows: all.slice(query.skip, query.skip + query.take), total: all.length };
    },
  };
  return { store, calls };
}

function scriptedStore(totals: number[]) {
  const calls: { now: Date; query: AcceptedDonationsQuery }[] = [];
  const store: AcceptedDonationsStore = {
    async findAcceptedDonations(now, query): Promise<AcceptedDonationsPage> {
      calls.push({ now, query });
      const total = totals[Math.min(calls.length - 1, totals.length - 1)] ?? 0;
      const count = Math.max(0, Math.min(query.take, total - query.skip));
      const rows = Array.from({ length: count }, (_, i) => row(query.skip + i + 1));
      return { rows, total };
    },
  };
  return { store, calls };
}

describe("listAcceptedDonations paging", () => {
  it("asks for the page window from page and pageSize and passes the total through", async () => {
    const { store, calls } = fakeStore(Array.from({ length: 25 }, (_, i) => row(i + 1)));

    const result = await listAcceptedDonations({ store }, { now: NOW, page: 2, pageSize: 5 });

    expect(calls).toEqual([{ now: NOW, query: { nameQuery: undefined, skip: 5, take: 5 } }]);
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

    const result = await listAcceptedDonations({ store }, { now: NOW, page: 9, pageSize: 10 });

    expect(result.page).toBe(3);
    expect(result.total).toBe(25);
    expect(result.donations).toHaveLength(5);
    expect(calls.map((call) => call.query.skip)).toEqual([80, 20]);
  });

  it("re-checks the page against the total of every read when the total shrinks", async () => {
    const { store, calls } = scriptedStore([21, 20, 20]);

    const result = await listAcceptedDonations({ store }, { now: NOW, page: 4, pageSize: 10 });

    expect(calls.map((call) => call.query.skip)).toEqual([30, 20, 10]);
    expect(result.page).toBe(2);
    expect(result.total).toBe(20);
    expect(result.donations).toHaveLength(10);
  });

  it("fails after three reads instead of reporting a page it did not read", async () => {
    const { store, calls } = scriptedStore([80, 60, 40]);

    await expect(
      listAcceptedDonations({ store }, { now: NOW, page: 10, pageSize: 10 }),
    ).rejects.toBeInstanceOf(AcceptedDonationsChangedError);
    expect(calls).toHaveLength(3);
  });

  it("passes the name search to the store unchanged", async () => {
    const { store, calls } = fakeStore([row(1)]);

    await listAcceptedDonations({ store }, { now: NOW, q: "Maria", page: 1, pageSize: 10 });

    expect(calls[0]?.query.nameQuery).toBe("Maria");
  });

  it("treats a blank search as no search", async () => {
    const all = [row(1), row(2), row(3)];
    const calls: { now: Date; query: AcceptedDonationsQuery }[] = [];
    const store: AcceptedDonationsStore = {
      async findAcceptedDonations(now, query): Promise<AcceptedDonationsPage> {
        calls.push({ now, query });
        const nameQuery = query.nameQuery;
        // The store guards a blank name query the same way; the page must not narrow.
        const matches =
          nameQuery === undefined || nameQuery === ""
            ? all
            : all.filter((item) => item.foodName.includes(nameQuery));
        return {
          rows: matches.slice(query.skip, query.skip + query.take),
          total: matches.length,
        };
      },
    };

    const result = await listAcceptedDonations({ store }, { now: NOW, q: "", page: 1, pageSize: 10 });

    expect(calls[0]?.query.nameQuery).toBe("");
    expect(result.donations.map((item) => item.donationId)).toEqual([
      "id-001",
      "id-002",
      "id-003",
    ]);
    expect(result.total).toBe(3);
  });

  it("keeps the live filter and the pickup-end sort on the page it serves", async () => {
    const rows: AcceptedDonationRow[] = [
      row(3),
      row(2),
      row(1),
      { ...row(4), donationId: "not-accepted", status: "POSTED" },
      { ...row(5), donationId: "deleted", deletedAt: NOW },
      { ...row(6), donationId: "past", pickupEnd: new Date(NOW.getTime() - 60_000) },
    ];
    const store: AcceptedDonationsStore = {
      async findAcceptedDonations(): Promise<AcceptedDonationsPage> {
        return { rows, total: rows.length };
      },
    };

    const result = await listAcceptedDonations({ store }, { now: NOW, page: 1, pageSize: 10 });

    expect(result.donations.map((item) => item.donationId)).toEqual([
      "id-001",
      "id-002",
      "id-003",
    ]);
    // The total describes the store's filter; the re-check never rewrites it.
    expect(result.total).toBe(6);
  });
});
