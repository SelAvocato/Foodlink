import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/contracts/authz";
import type { ActiveVolunteerRow, ActiveVolunteersPage } from "@/server/admin/active-volunteers";
import { prismaActiveVolunteersStore } from "@/server/admin/prisma-active-volunteers-store";
import { AuthorizationError, requireRole } from "@/server/auth/require-role";
import { GET } from "./route";

vi.mock("@/server/auth/require-role", () => {
  class AuthorizationError extends Error {
    constructor(
      public readonly code: "UNAUTHENTICATED" | "INACTIVE_ACCOUNT" | "FORBIDDEN",
      message: string,
    ) {
      super(message);
      this.name = "AuthorizationError";
    }
  }
  return { AuthorizationError, requireRole: vi.fn() };
});
vi.mock("@/server/admin/prisma-active-volunteers-store", () => ({
  prismaActiveVolunteersStore: { findActiveVolunteers: vi.fn() },
}));

const adminActor: AuthenticatedActor = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin User",
  role: "ADMIN",
  status: "ACTIVE",
};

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

function page(rows: ActiveVolunteerRow[] = [], total = rows.length): ActiveVolunteersPage {
  return { rows, total };
}

function get(query = ""): Promise<Response> {
  return GET(new Request(`http://localhost/api/admin/volunteers${query}`));
}

function findActiveVolunteers() {
  return vi.mocked(prismaActiveVolunteersStore.findActiveVolunteers);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(adminActor);
  findActiveVolunteers().mockResolvedValue(page());
});

describe("GET /api/admin/volunteers", () => {
  it("answers 401 before reading the query when there is no session", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      new AuthorizationError("UNAUTHENTICATED", "Sign in to access this resource."),
    );

    // page=0 would be a 400 if the query were read first.
    const res = await get("?page=0");

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: "UNAUTHENTICATED",
      message: "Sign in to access this resource.",
    });
    expect(findActiveVolunteers()).not.toHaveBeenCalled();
  });

  it.each(["DONOR", "VOLUNTEER"] as const)("answers 403 for a signed-in %s", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      new AuthorizationError("FORBIDDEN", "Your role cannot access this resource."),
    );

    const res = await get();

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "FORBIDDEN",
      message: "Your role cannot access this resource.",
    });
    expect(requireRole).toHaveBeenCalledWith(["ADMIN"]);
    expect(findActiveVolunteers()).not.toHaveBeenCalled();
  });

  it("answers 403 when the account is not active", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      new AuthorizationError("INACTIVE_ACCOUNT", "Your account is not active."),
    );

    const res = await get();

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "INACTIVE_ACCOUNT",
      message: "Your account is not active.",
    });
    expect(findActiveVolunteers()).not.toHaveBeenCalled();
  });

  it.each([
    "pageSize=51",
    "pageSize=0",
    "pageSize=abc",
    "page=0",
    "page=10001",
    "limit=10",
    "search=Ana",
  ])("answers 400 INVALID_REQUEST with details for ?%s", async (query) => {
    const res = await get(`?${query}`);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("INVALID_REQUEST");
    expect(body.details).toBeDefined();
    expect(findActiveVolunteers()).not.toHaveBeenCalled();
  });

  it("returns the page with the defaults page 1, page size 10 and no search", async () => {
    findActiveVolunteers().mockResolvedValue(
      page([
        row({ id: "volunteer-a", fullName: "Ana Reyes" }),
        row({ id: "volunteer-b", fullName: "Carlo Dela Cruz", availability: null }),
      ]),
    );

    const res = await get();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      volunteers: [
        { volunteerId: "volunteer-a", fullName: "Ana Reyes", availability: "Weekends" },
        { volunteerId: "volunteer-b", fullName: "Carlo Dela Cruz", availability: null },
      ],
      total: 2,
      page: 1,
      pageSize: 10,
    });
    expect(findActiveVolunteers()).toHaveBeenCalledTimes(1);
    expect(findActiveVolunteers()).toHaveBeenCalledWith({
      nameQuery: undefined,
      skip: 0,
      take: 10,
    });
  });

  it("passes the name search and the page window to the store", async () => {
    findActiveVolunteers().mockResolvedValue(page([], 7));

    const res = await get("?q=Ana&page=2&pageSize=5");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(findActiveVolunteers()).toHaveBeenCalledTimes(1);
    expect(findActiveVolunteers()).toHaveBeenCalledWith({
      nameQuery: "Ana",
      skip: 5,
      take: 5,
    });
    expect(body).toEqual({ volunteers: [], total: 7, page: 2, pageSize: 5 });
  });

  it("treats a blank search as no search", async () => {
    await get("?q=%20%20");

    expect(findActiveVolunteers()).toHaveBeenCalledWith({
      nameQuery: undefined,
      skip: 0,
      take: 10,
    });
  });

  it("serves the last page when the requested page is past the end", async () => {
    findActiveVolunteers()
      .mockResolvedValueOnce(page([], 12))
      .mockResolvedValueOnce(page([row({ id: "last-a" }), row({ id: "last-b" })], 12));

    const res = await get("?page=5");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(findActiveVolunteers()).toHaveBeenCalledTimes(2);
    expect(findActiveVolunteers()).toHaveBeenNthCalledWith(1, {
      nameQuery: undefined,
      skip: 40,
      take: 10,
    });
    expect(findActiveVolunteers()).toHaveBeenNthCalledWith(2, {
      nameQuery: undefined,
      skip: 10,
      take: 10,
    });
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(10);
    expect(body.total).toBe(12);
    expect(body.volunteers.map((item: { volunteerId: string }) => item.volunteerId)).toEqual([
      "last-a",
      "last-b",
    ]);
  });

  it("returns only the three row fields, so a leaky store row cannot expose anything else", async () => {
    const leaky = Object.assign(row({ id: "leaky-1" }), {
      email: "volunteer@example.com",
      contactNumber: "+639170000000",
      address: "12 Mabini St, Quezon City",
      passwordHash: "secret-hash",
      documents: [{ storageKey: "proofs/secret-key.jpg" }],
    });
    findActiveVolunteers().mockResolvedValue(page([leaky]));

    const res = await get();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["page", "pageSize", "total", "volunteers"]);
    expect(Object.keys(body.volunteers[0]).sort()).toEqual([
      "availability",
      "fullName",
      "volunteerId",
    ]);
    const serialized = JSON.stringify(body);
    for (const leaked of [
      "volunteer@example.com",
      "+639170000000",
      "Mabini",
      "secret-hash",
      "secret-key",
      "contactNumber",
      "password",
      "documents",
    ]) {
      expect(serialized).not.toContain(leaked);
    }
  });

  it("returns 200 with an empty page when no volunteer matches", async () => {
    const res = await get();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      volunteers: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
  });

  it("answers 500 with a generic message and logs only a safe summary", async () => {
    findActiveVolunteers().mockRejectedValue(new Error("users table missing"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const res = await get();

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: "INTERNAL_ERROR",
        message: "The active volunteer list could not be loaded.",
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).not.toContain("table missing");
      expect(logged).toContain("errorName");
    } finally {
      consoleError.mockRestore();
    }
  });
});
