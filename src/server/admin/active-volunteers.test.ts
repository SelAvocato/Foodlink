import { describe, expect, it } from "vitest";
import {
  listActiveVolunteers,
  type ActiveVolunteerRow,
  type ActiveVolunteersPage,
  type ActiveVolunteersQuery,
  type ActiveVolunteersStore,
} from "./active-volunteers";

class FakeActiveVolunteersStore implements ActiveVolunteersStore {
  rows: ActiveVolunteerRow[] = [];
  total: number | undefined;
  /** Queued answers, used first and in order; each records its own call. */
  pages: ActiveVolunteersPage[] = [];
  calls: ActiveVolunteersQuery[] = [];

  async findActiveVolunteers(input: ActiveVolunteersQuery): Promise<ActiveVolunteersPage> {
    this.calls.push({ ...input });
    const queued = this.pages.shift();
    if (queued) return queued;
    return { rows: [...this.rows], total: this.total ?? this.rows.length };
  }
}

function row(overrides: Partial<ActiveVolunteerRow> = {}): ActiveVolunteerRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    fullName: "Test Volunteer",
    availability: "Weekends",
    role: "VOLUNTEER",
    status: "ACTIVE",
    deletedAt: null,
    ...overrides,
  };
}

describe("listActiveVolunteers", () => {
  it("passes the search and the page window, and returns the store total", async () => {
    const store = new FakeActiveVolunteersStore();
    store.rows = [row({ id: "u1" }), row({ id: "u2" })];
    store.total = 2;

    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 10 });

    expect(store.calls).toEqual([{ nameQuery: undefined, skip: 0, take: 10 }]);
    expect(result).toEqual({
      volunteers: [
        { volunteerId: "u1", fullName: "Test Volunteer", availability: "Weekends" },
        { volunteerId: "u2", fullName: "Test Volunteer", availability: "Weekends" },
      ],
      total: 2,
      page: 1,
      pageSize: 10,
    });
  });

  it("sends the name search and the skip of the requested page", async () => {
    const store = new FakeActiveVolunteersStore();
    store.total = 7;

    const result = await listActiveVolunteers(
      { store },
      { q: "Ana", page: 2, pageSize: 5 },
    );

    expect(store.calls).toEqual([{ nameQuery: "Ana", skip: 5, take: 5 }]);
    expect(result.total).toBe(7);
    expect(result.page).toBe(2);
  });

  it("orders by full name ascending, then id for a stable order", async () => {
    const store = new FakeActiveVolunteersStore();
    store.rows = [
      row({ id: "u3", fullName: "Mika Santos" }),
      row({ id: "u2", fullName: "Ana Reyes" }),
      row({ id: "u0", fullName: "Carlo Dela Cruz" }),
      row({ id: "u1", fullName: "Ana Reyes" }),
    ];

    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 50 });

    expect(result.volunteers.map((item) => [item.fullName, item.volunteerId])).toEqual([
      ["Ana Reyes", "u1"],
      ["Ana Reyes", "u2"],
      ["Carlo Dela Cruz", "u0"],
      ["Mika Santos", "u3"],
    ]);
  });

  it("keeps only ACTIVE, non-deleted volunteers even if the store widens the list", async () => {
    const store = new FakeActiveVolunteersStore();
    store.rows = [
      row({ id: "volunteer-1" }),
      row({ id: "donor-1", role: "DONOR" }),
      row({ id: "admin-1", role: "ADMIN" }),
      row({ id: "suspended-1", status: "SUSPENDED" }),
      row({ id: "deleted-1", deletedAt: new Date("2026-11-01T00:00:00.000Z") }),
    ];

    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 10 });

    expect(result.volunteers.map((item) => item.volunteerId)).toEqual(["volunteer-1"]);
  });

  it("trims rows the store returns beyond the page size", async () => {
    const store = new FakeActiveVolunteersStore();
    store.rows = [row({ id: "a" }), row({ id: "b" }), row({ id: "c" })];

    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 2 });

    expect(store.calls).toEqual([{ nameQuery: undefined, skip: 0, take: 2 }]);
    expect(result.volunteers.map((item) => item.volunteerId)).toEqual(["a", "b"]);
  });

  it("returns the total exactly as the store gave it", async () => {
    const store = new FakeActiveVolunteersStore();
    store.rows = [row({ id: "a" })];
    store.total = 99;

    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 10 });

    expect(store.calls).toHaveLength(1);
    expect(result.total).toBe(99);
    expect(result.volunteers).toHaveLength(1);
  });

  it("clamps a page past the end to the last page and asks the store once more", async () => {
    const store = new FakeActiveVolunteersStore();
    store.pages = [
      { rows: [], total: 12 },
      { rows: [row({ id: "last-a" }), row({ id: "last-b" })], total: 12 },
    ];

    const result = await listActiveVolunteers({ store }, { page: 5, pageSize: 10 });

    expect(store.calls).toEqual([
      { nameQuery: undefined, skip: 40, take: 10 },
      { nameQuery: undefined, skip: 10, take: 10 },
    ]);
    expect(result.page).toBe(2);
    expect(result.pageSize).toBe(10);
    expect(result.total).toBe(12);
    expect(result.volunteers.map((item) => item.volunteerId)).toEqual(["last-a", "last-b"]);
  });

  it("clamps when the skip lands exactly on the total", async () => {
    const store = new FakeActiveVolunteersStore();
    store.pages = [{ rows: [], total: 20 }, { rows: [row({ id: "last" })], total: 20 }];

    const result = await listActiveVolunteers({ store }, { q: "Ana", page: 3, pageSize: 10 });

    expect(store.calls).toEqual([
      { nameQuery: "Ana", skip: 20, take: 10 },
      { nameQuery: "Ana", skip: 10, take: 10 },
    ]);
    expect(result.page).toBe(2);
  });

  it("serves page 1 when the search has no match on a later page", async () => {
    const store = new FakeActiveVolunteersStore();

    const result = await listActiveVolunteers({ store }, { q: "Nobody", page: 3, pageSize: 10 });

    expect(store.calls).toEqual([
      { nameQuery: "Nobody", skip: 20, take: 10 },
      { nameQuery: "Nobody", skip: 0, take: 10 },
    ]);
    expect(result).toEqual({
      volunteers: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
  });

  it("builds each item from an allow-list, so extra store fields never leak", async () => {
    const store = new FakeActiveVolunteersStore();
    const leaky = Object.assign(row(), {
      email: "volunteer@example.com",
      contactNumber: "+639170000000",
      address: "12 Mabini St, Quezon City",
      passwordHash: "secret-hash",
      documents: [{ storageKey: "proofs/secret-key.jpg" }],
    });
    store.rows = [leaky];

    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 10 });

    expect(Object.keys(result).sort()).toEqual(["page", "pageSize", "total", "volunteers"]);
    expect(Object.keys(result.volunteers[0] ?? {}).sort()).toEqual([
      "availability",
      "fullName",
      "volunteerId",
    ]);
    const serialized = JSON.stringify(result);
    for (const leaked of [
      "volunteer@example.com",
      "+639170000000",
      "Mabini",
      "secret-hash",
      "secret-key",
    ]) {
      expect(serialized).not.toContain(leaked);
    }
  });
});
