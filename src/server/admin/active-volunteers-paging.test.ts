import { describe, expect, it } from "vitest";
import type {
  ActiveVolunteerRow,
  ActiveVolunteersQuery,
  ActiveVolunteersStore,
} from "@/server/admin/active-volunteers";
import { ActiveVolunteersChangedError, listActiveVolunteers } from "@/server/admin/active-volunteers";

function row(n: number): ActiveVolunteerRow {
  const label = String(n).padStart(3, "0");
  return {
    id: `id-${label}`,
    fullName: `Volunteer ${label}`,
    availability: null,
    role: "VOLUNTEER",
    status: "ACTIVE",
    deletedAt: null,
  };
}

function fakeStore(all: ActiveVolunteerRow[]) {
  const calls: ActiveVolunteersQuery[] = [];
  const store: ActiveVolunteersStore = {
    async findActiveVolunteers(input) {
      calls.push(input);
      return { rows: all.slice(input.skip, input.skip + input.take), total: all.length };
    },
  };
  return { store, calls };
}

function scriptedStore(totals: number[]) {
  const calls: ActiveVolunteersQuery[] = [];
  const store: ActiveVolunteersStore = {
    async findActiveVolunteers(input) {
      calls.push(input);
      const total = totals[Math.min(calls.length - 1, totals.length - 1)] ?? 0;
      const count = Math.max(0, Math.min(input.take, total - input.skip));
      const rows = Array.from({ length: count }, (_, i) => row(input.skip + i + 1));
      return { rows, total };
    },
  };
  return { store, calls };
}

describe("listActiveVolunteers paging", () => {
  it("returns page 1 with no rows when nothing matches, even if a later page was asked for", async () => {
    const { store } = fakeStore([]);
    const result = await listActiveVolunteers({ store }, { page: 5, pageSize: 10 });
    expect(result).toEqual({ volunteers: [], total: 0, page: 1, pageSize: 10 });
  });

  it("asks the store once for page 1 when nothing matches", async () => {
    const { store, calls } = fakeStore([]);
    const result = await listActiveVolunteers({ store }, { page: 1, pageSize: 10 });
    expect(result.page).toBe(1);
    expect(calls).toHaveLength(1);
  });

  it("serves the last page when the requested page is past the end", async () => {
    const { store, calls } = fakeStore(Array.from({ length: 25 }, (_, i) => row(i + 1)));
    const result = await listActiveVolunteers({ store }, { page: 9, pageSize: 10 });
    expect(result.page).toBe(3);
    expect(result.total).toBe(25);
    expect(result.volunteers).toHaveLength(5);
    expect(calls.map((call) => call.skip)).toEqual([80, 20]);
  });

  it("passes the name search to the store unchanged", async () => {
    const { store, calls } = fakeStore([row(1)]);
    await listActiveVolunteers({ store }, { q: "Ana", page: 1, pageSize: 10 });
    expect(calls[0]?.nameQuery).toBe("Ana");
  });

  it("re-checks the page against the total of every read when the total shrinks", async () => {
    const { store, calls } = scriptedStore([21, 20, 20]);
    const result = await listActiveVolunteers({ store }, { page: 4, pageSize: 10 });
    expect(calls.map((call) => call.skip)).toEqual([30, 20, 10]);
    expect(result.page).toBe(2);
    expect(result.total).toBe(20);
    expect(result.volunteers).toHaveLength(10);
  });

  it("fails after three reads instead of reporting a page it did not read", async () => {
    const { store, calls } = scriptedStore([80, 60, 40]);
    await expect(
      listActiveVolunteers({ store }, { page: 10, pageSize: 10 }),
    ).rejects.toBeInstanceOf(ActiveVolunteersChangedError);
    expect(calls).toHaveLength(3);
  });
});
