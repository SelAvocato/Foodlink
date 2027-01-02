import { describe, expect, it } from "vitest";
import { donorDonationPhotosSchema } from "./donor-donation-detail";

const PHOTO = {
  url: "https://signed.example/photo.jpg?token=fake",
  uploadedAt: "2026-11-13T08:00:00.000Z",
};

function parse(photos: unknown) {
  return donorDonationPhotosSchema.safeParse(photos);
}

describe("donorDonationPhotosSchema", () => {
  it("accepts pickup, handover and distribution photos with their upload time", () => {
    const result = parse({
      pickup: PHOTO,
      handover: null,
      distribution: [
        PHOTO,
        { url: "https://signed.example/photo-2.jpg?token=fake", uploadedAt: "2026-11-13T09:00:00.000Z" },
      ],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.pickup).toEqual(PHOTO);
      expect(result.data.handover).toBeNull();
      expect(result.data.distribution).toHaveLength(2);
    }
  });

  it("rejects the old string photo shape", () => {
    expect(parse({ pickup: PHOTO.url, handover: null, distribution: [] }).success).toBe(false);
    expect(
      parse({ pickup: null, handover: null, distribution: [PHOTO.url] }).success,
    ).toBe(false);
  });

  it("rejects extra keys on a photo", () => {
    expect(
      parse({
        pickup: { ...PHOTO, key: "pickup/secret.jpg" },
        handover: null,
        distribution: [],
      }).success,
    ).toBe(false);
  });

  it("rejects a photo without uploadedAt", () => {
    expect(
      parse({
        pickup: { url: PHOTO.url },
        handover: null,
        distribution: [],
      }).success,
    ).toBe(false);
  });

  it("rejects uploadedAt that is not an ISO 8601 datetime", () => {
    for (const uploadedAt of ["13 Nov 2026", "2026-11-13", 1700000000000]) {
      expect(
        parse({
          pickup: { url: PHOTO.url, uploadedAt },
          handover: null,
          distribution: [],
        }).success,
      ).toBe(false);
    }
  });

  it("rejects extra keys on the outer photos object", () => {
    expect(
      parse({ pickup: null, handover: null, distribution: [], key: "handover/secret.jpg" })
        .success,
    ).toBe(false);
  });
});
