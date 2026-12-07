import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/contracts/authz";
import type { AdminDonationQueueItem } from "@/contracts/admin-donation-queue";
import { DonationQueueChangedError } from "@/server/admin/donation-queue";
import { prismaDonationQueueStore } from "@/server/admin/prisma-donation-queue-store";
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
vi.mock("@/server/admin/prisma-donation-queue-store", () => ({
  prismaDonationQueueStore: { findDonationQueue: vi.fn() },
}));

const adminActor: AuthenticatedActor = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin User",
  role: "ADMIN",
  status: "ACTIVE",
};

const CATEGORIES = [
  { id: 1, name: "Bakery" },
  { id: 2, name: "Cooked meals" },
];

function item(overrides: Partial<AdminDonationQueueItem> = {}): AdminDonationQueueItem {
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

function page(rows: AdminDonationQueueItem[] = [], total = rows.length) {
  return { rows, total, categories: CATEGORIES };
}

function jsonItem(row: AdminDonationQueueItem) {
  return {
    ...row,
    pickupStart: row.pickupStart?.toISOString() ?? null,
    pickupEnd: row.pickupEnd?.toISOString() ?? null,
    postedAt: row.postedAt?.toISOString() ?? null,
  };
}

function get(query = ""): Promise<Response> {
  return GET(new Request(`http://localhost/api/admin/donations/queue${query}`));
}

function findDonationQueue() {
  return vi.mocked(prismaDonationQueueStore.findDonationQueue);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(adminActor);
  findDonationQueue().mockResolvedValue(page());
});

describe("GET /api/admin/donations/queue", () => {
  it("answers 401 before reading the query when there is no session", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      new AuthorizationError("UNAUTHENTICATED", "Sign in to access this resource."),
    );

    // limit is refused now, so ?limit=0 would be a 400 if the query were read first.
    const res = await get("?limit=0");

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: "UNAUTHENTICATED",
      message: "Sign in to access this resource.",
    });
    expect(findDonationQueue()).not.toHaveBeenCalled();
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
    expect(findDonationQueue()).not.toHaveBeenCalled();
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
    expect(findDonationQueue()).not.toHaveBeenCalled();
  });

  it.each([
    "limit=10",
    "page=0",
    "page=10001",
    "page=1.5",
    "page=abc",
    "pageSize=0",
    "pageSize=51",
    "pageSize=abc",
    "order=ASC",
    "order=up",
    "order=",
    "foodCategoryId=0",
    "foodCategoryId=40000",
    "status=POSTED",
  ])("answers 400 INVALID_REQUEST with details for ?%s", async (query) => {
    const res = await get(`?${query}`);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("INVALID_REQUEST");
    expect(body.details).toBeDefined();
    expect(findDonationQueue()).not.toHaveBeenCalled();
  });

  it("returns the page with the defaults page 1, page size 10, ascending order and no search", async () => {
    const rows = [
      item({ donationId: "d1", foodName: "Fresh produce" }),
      item({
        donationId: "d2",
        foodName: "Bread and pastries",
        category: "Bakery",
        donorName: "Maria Lopez",
        donorType: "INDIVIDUAL",
        pickupEnd: new Date("2026-11-10T14:00:00.000Z"),
      }),
    ];
    findDonationQueue().mockResolvedValue(page(rows));

    const res = await get();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      donations: rows.map(jsonItem),
      total: 2,
      page: 1,
      pageSize: 10,
      categories: CATEGORIES,
    });
    expect(findDonationQueue()).toHaveBeenCalledTimes(1);
    expect(findDonationQueue()).toHaveBeenCalledWith({
      foodCategoryId: null,
      nameQuery: undefined,
      order: "asc",
      skip: 0,
      take: 10,
    });
  });

  it("passes the search, the order, the category filter and the page window to the store", async () => {
    findDonationQueue().mockResolvedValue(page([], 7));

    const res = await get("?q=Maria&page=2&pageSize=5&order=desc&foodCategoryId=3");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(findDonationQueue()).toHaveBeenCalledTimes(1);
    expect(findDonationQueue()).toHaveBeenCalledWith({
      foodCategoryId: 3,
      nameQuery: "Maria",
      order: "desc",
      skip: 5,
      take: 5,
    });
    expect(body).toEqual({
      donations: [],
      total: 7,
      page: 2,
      pageSize: 5,
      categories: CATEGORIES,
    });
  });

  it("treats a blank search as no search", async () => {
    await get("?q=%20%20");

    expect(findDonationQueue()).toHaveBeenCalledWith({
      foodCategoryId: null,
      nameQuery: undefined,
      order: "asc",
      skip: 0,
      take: 10,
    });
  });

  it("serves the last page when the requested page is past the end", async () => {
    findDonationQueue()
      .mockResolvedValueOnce(page([], 12))
      .mockResolvedValueOnce(
        page([item({ donationId: "last-a" }), item({ donationId: "last-b" })], 12),
      );

    const res = await get("?page=5");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(findDonationQueue()).toHaveBeenCalledTimes(2);
    expect(findDonationQueue()).toHaveBeenNthCalledWith(1, {
      foodCategoryId: null,
      nameQuery: undefined,
      order: "asc",
      skip: 40,
      take: 10,
    });
    expect(findDonationQueue()).toHaveBeenNthCalledWith(2, {
      foodCategoryId: null,
      nameQuery: undefined,
      order: "asc",
      skip: 10,
      take: 10,
    });
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(10);
    expect(body.total).toBe(12);
    expect(body.donations.map((row: { donationId: string }) => row.donationId)).toEqual([
      "last-a",
      "last-b",
    ]);
  });

  it("returns only the allow-listed fields, never contact details, QR or storage keys", async () => {
    const leaky = Object.assign(item(), {
      donorEmail: "donor@example.com",
      donorPhone: "+639170000000",
      donorUserId: "donor-user-id",
      addressId: "address-id",
      pickupAddressId: "address-id",
      qrToken: "qr-token-value",
      storageKey: "food-photos/secret.jpg",
    });
    findDonationQueue().mockResolvedValue(page([leaky]));

    const res = await get();
    const body = await res.json();

    expect(Object.keys(body).sort()).toEqual([
      "categories",
      "donations",
      "page",
      "pageSize",
      "total",
    ]);
    expect(Object.keys(body.donations[0]).sort()).toEqual([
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
    const serialized = JSON.stringify(body);
    for (const leaked of ["donor@example.com", "+639170000000", "donor-user-id", "address-id", "qr-token-value", "secret.jpg", "email", "phone", "qr", "token", "storage"]) {
      expect(serialized).not.toContain(leaked);
    }
  });

  it("returns 200 with the full shape when the queue is empty", async () => {
    const res = await get();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      donations: [],
      total: 0,
      page: 1,
      pageSize: 10,
      categories: CATEGORIES,
    });
  });

  it("answers 500 with a generic message and logs only a safe summary", async () => {
    findDonationQueue().mockRejectedValue(
      new Error("relation fn_admin_donation_queue does not exist"),
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const res = await get();

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: "INTERNAL_ERROR",
        message: "The donation queue could not be loaded.",
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).not.toContain("does not exist");
      expect(logged).toContain("errorName");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("answers the same generic 500 when the queue changed while it was read", async () => {
    findDonationQueue().mockRejectedValue(new DonationQueueChangedError());
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const res = await get();

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: "INTERNAL_ERROR",
        message: "The donation queue could not be loaded.",
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).not.toContain("changed while");
      expect(logged).toContain("errorName");
    } finally {
      consoleError.mockRestore();
    }
  });
});
