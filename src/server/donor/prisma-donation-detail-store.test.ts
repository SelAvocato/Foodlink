import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  findImages: vi.fn(),
  findDistributionPhotos: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    donation_images: { findMany: mocks.findImages },
    distribution_entry_photos: { findMany: mocks.findDistributionPhotos },
  },
}));

import { prismaDonationDetailStore } from "./prisma-donation-detail-store";

const DONATION_ID = "11111111-1111-4111-8111-111111111111";
const DONOR_ID = "22222222-2222-4222-8222-222222222222";
const PICKUP_KEY = "pickup/33333333-3333-4333-8333-333333333333.jpg";
const OLD_PICKUP_KEY = "pickup/44444444-4444-4444-8444-444444444444.jpg";
const HANDOVER_KEY = "handover/55555555-5555-4555-8555-555555555555.jpg";
const DISTRIBUTION_KEY_1 = "handover/66666666-6666-4666-8666-666666666666.jpg";
const DISTRIBUTION_KEY_2 = "handover/77777777-7777-4777-8777-777777777777.jpg";
const PICKUP_AT = new Date("2026-11-13T08:00:00.000Z");
const HANDOVER_AT = new Date("2026-11-13T09:00:00.000Z");
const DISTRIBUTION_AT_1 = new Date("2026-11-13T10:00:00.000Z");
const DISTRIBUTION_AT_2 = new Date("2026-11-13T11:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findImages.mockResolvedValue([]);
  mocks.findDistributionPhotos.mockResolvedValue([]);
});

describe("prismaDonationDetailStore.findPhotoKeys", () => {
  it("returns active pickup and handover photos plus every distribution photo with upload time", async () => {
    mocks.findImages.mockResolvedValue([
      { storage_key: PICKUP_KEY, image_role: "PICKUP_PHOTO", created_at: PICKUP_AT },
      { storage_key: HANDOVER_KEY, image_role: "HANDOVER_PROOF", created_at: HANDOVER_AT },
    ]);
    mocks.findDistributionPhotos.mockResolvedValue([
      { storage_key: DISTRIBUTION_KEY_1, created_at: DISTRIBUTION_AT_1 },
      { storage_key: DISTRIBUTION_KEY_2, created_at: DISTRIBUTION_AT_2 },
    ]);

    await expect(prismaDonationDetailStore.findPhotoKeys(DONATION_ID)).resolves.toEqual({
      pickup: { key: PICKUP_KEY, uploadedAt: PICKUP_AT },
      handover: { key: HANDOVER_KEY, uploadedAt: HANDOVER_AT },
      distribution: [
        { key: DISTRIBUTION_KEY_1, uploadedAt: DISTRIBUTION_AT_1 },
        { key: DISTRIBUTION_KEY_2, uploadedAt: DISTRIBUTION_AT_2 },
      ],
    });
  });

  it("reads only active pickup and handover rows, newest first", async () => {
    await prismaDonationDetailStore.findPhotoKeys(DONATION_ID);

    expect(mocks.findImages).toHaveBeenCalledWith({
      where: {
        donation_id: DONATION_ID,
        deleted_at: null,
        image_role: { in: ["PICKUP_PHOTO", "HANDOVER_PROOF"] },
      },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      select: { storage_key: true, image_role: true, created_at: true },
    });
  });

  it("orders distribution photos by entry date, then photo created_at, then id", async () => {
    await prismaDonationDetailStore.findPhotoKeys(DONATION_ID);

    expect(mocks.findDistributionPhotos).toHaveBeenCalledWith({
      where: { distribution_entries: { donation_id: DONATION_ID } },
      orderBy: [
        { distribution_entries: { distributed_on: "asc" } },
        { created_at: "asc" },
        { id: "asc" },
      ],
      select: { storage_key: true, created_at: true },
    });
  });

  it("uses the newest row when two active photos share a role", async () => {
    // The query returns newest first; the first row of each role wins.
    const olderPickupAt = new Date("2026-11-12T08:00:00.000Z");
    mocks.findImages.mockResolvedValue([
      { storage_key: PICKUP_KEY, image_role: "PICKUP_PHOTO", created_at: PICKUP_AT },
      { storage_key: HANDOVER_KEY, image_role: "HANDOVER_PROOF", created_at: HANDOVER_AT },
      { storage_key: OLD_PICKUP_KEY, image_role: "PICKUP_PHOTO", created_at: olderPickupAt },
    ]);

    const keys = await prismaDonationDetailStore.findPhotoKeys(DONATION_ID);

    expect(keys.pickup).toEqual({ key: PICKUP_KEY, uploadedAt: PICKUP_AT });
  });

  it("returns nulls and an empty list when the donation has no photos", async () => {
    await expect(prismaDonationDetailStore.findPhotoKeys(DONATION_ID)).resolves.toEqual({
      pickup: null,
      handover: null,
      distribution: [],
    });
  });

  it("never runs the report SQL for the photo read", async () => {
    await prismaDonationDetailStore.findPhotoKeys(DONATION_ID);

    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("keeps the existing report read unchanged (DONOR role and the EXISTS ownership check)", async () => {
    mocks.queryRaw.mockResolvedValue([{ report: { donation: { id: DONATION_ID, status: "POSTED" } } }]);

    await expect(prismaDonationDetailStore.findReport(DONATION_ID, DONOR_ID)).resolves.toEqual({
      donation: { id: DONATION_ID, status: "POSTED" },
    });

    const [strings] = mocks.queryRaw.mock.calls[0] as unknown as [TemplateStringsArray, unknown[]];
    const sql = strings.join(" ");
    expect(sql).toContain("fn_donation_report");
    expect(sql).toContain("'DONOR'::user_role");
    expect(sql).toContain("d.donor_id = ");
    expect(sql).toContain("d.deleted_at IS NULL");
  });
});
