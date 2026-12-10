import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/contracts/authz";
import { AuthorizationError, requireRole } from "@/server/auth/require-role";
import { getDonorAchievements } from "@/server/donor/donor-achievements";
import type { DonorAchievements } from "@/server/donor/donor-achievements";
import { prismaDonorAchievementsStore } from "@/server/donor/prisma-donor-achievements-store";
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
vi.mock("@/server/donor/donor-achievements", () => ({ getDonorAchievements: vi.fn() }));
vi.mock("@/server/donor/prisma-donor-achievements-store", () => ({
  prismaDonorAchievementsStore: {},
}));

const donorActor: AuthenticatedActor = {
  id: "donor-1",
  email: "donor@example.com",
  name: "Test Donor",
  role: "DONOR",
  status: "ACTIVE",
};

// Test fixtures only: these are not the organization's real badges or thresholds.
const ACHIEVEMENTS: DonorAchievements = {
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
      description: null,
      metric: "DONATIONS_COMPLETED",
      threshold: 50,
      current: 12,
    },
  ],
};

function service() {
  return vi.mocked(getDonorAchievements);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(donorActor);
  service().mockResolvedValue(ACHIEVEMENTS);
});

describe("GET /api/donor/achievements", () => {
  it("answers 401 before touching the service when there is no session", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      new AuthorizationError("UNAUTHENTICATED", "Sign in to access this resource."),
    );

    const res = await GET();

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: "UNAUTHENTICATED",
      message: "Sign in to access this resource.",
    });
    expect(requireRole).toHaveBeenCalledWith(["DONOR"]);
    expect(service()).not.toHaveBeenCalled();
  });

  it.each(["VOLUNTEER", "ADMIN"] as const)("answers 403 for a signed-in %s", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      new AuthorizationError("FORBIDDEN", "Your role cannot access this resource."),
    );

    const res = await GET();

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "FORBIDDEN",
      message: "Your role cannot access this resource.",
    });
    expect(requireRole).toHaveBeenCalledWith(["DONOR"]);
    expect(service()).not.toHaveBeenCalled();
  });

  it("returns the achievements with Cache-Control: no-store", async () => {
    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    // toEqual on the whole body: nothing beyond totals, earned and inProgress may appear.
    expect(await res.json()).toEqual(ACHIEVEMENTS);
  });

  it("sends only the session actor id to the service, so no other donor's data can appear", async () => {
    const res = await GET();

    expect(res.status).toBe(200);
    // There is no id in the URL or body; the session is the only source.
    expect(service()).toHaveBeenCalledTimes(1);
    expect(service()).toHaveBeenCalledWith(
      { store: prismaDonorAchievementsStore },
      { userId: donorActor.id },
    );
  });

  it("answers 500 with a generic message and logs a safe summary only", async () => {
    service().mockRejectedValue(new Error("database is down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const res = await GET();

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: "INTERNAL_ERROR",
        message: "The achievements could not be loaded.",
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      const [label, details] = consoleError.mock.calls[0];
      expect(label).toBe("Donor achievements read failed");
      expect(details).toMatchObject({ errorName: "Error" });
      // Only the safe summary reaches the log: never the thrown message.
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain("database is down");
    } finally {
      consoleError.mockRestore();
    }
  });
});
