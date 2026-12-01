import { describe, expect, it } from "vitest";
import type {
  ActiveVolunteerRow,
  ActiveVolunteersQuery,
  ActiveVolunteersStore,
} from "@/server/admin/active-volunteers";
import { listActiveVolunteers } from "@/server/admin/active-volunteers";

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
});
