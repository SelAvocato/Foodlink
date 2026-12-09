import { afterEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  users: { count: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ prisma: prismaMock }));

import { prismaAdminPeopleStore } from "./prisma-people-store";

type CountInput = Parameters<typeof prismaAdminPeopleStore.countPeople>[0];
type SearchClause = Record<string, { contains: string; mode: string }>;

const baseInput = { role: "DONOR", status: "ALL", type: "ALL", q: "" } as unknown as CountInput;

function lastClauses(): Array<Record<string, unknown>> {
  const calls = prismaMock.users.count.mock.calls;
  return calls[calls.length - 1][0].where.AND;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("prismaAdminPeopleStore people search", () => {
  it("escapes LIKE wildcards in all three searched fields", async () => {
    prismaMock.users.count.mockResolvedValue(0);

    await prismaAdminPeopleStore.countPeople({ ...baseInput, q: "50%_b" } as CountInput);

    const clauses = lastClauses();
    expect(clauses).toHaveLength(2);
    const or = (clauses[1] as { OR: SearchClause[] }).OR;
    expect(or.map((clause) => Object.keys(clause)[0])).toEqual(["full_name", "business_name", "email"]);
    expect(or.map((clause) => Object.values(clause)[0].contains)).toEqual([
      "50\\%\\_b",
      "50\\%\\_b",
      "50\\%\\_b",
    ]);
    expect(or.every((clause) => Object.values(clause)[0].mode === "insensitive")).toBe(true);
  });

  it("adds no search clause when the search is empty", async () => {
    prismaMock.users.count.mockResolvedValue(0);

    await prismaAdminPeopleStore.countPeople(baseInput);

    expect(lastClauses()).toHaveLength(1);
  });
});
