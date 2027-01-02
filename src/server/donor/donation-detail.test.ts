import { describe, expect, it, vi } from "vitest";
import type {
  DonationPhotoKeys,
  DonorDonationDetailStorage,
  DonorDonationDetailStore,
} from "./donation-detail";
import { getDonorDonationDetail, PHOTO_SIGN_TIMEOUT_MS } from "./donation-detail";

const DONATION_ID = "11111111-1111-4111-8111-111111111111";
const DONOR_ID = "donor-1";
const PICKUP_KEY = "pickup/22222222-2222-4222-8222-222222222222.jpg";
const HANDOVER_KEY = "handover/33333333-3333-4333-8333-333333333333.jpg";
const DISTRIBUTION_KEY_1 = "handover/44444444-4444-4444-8444-444444444444.jpg";
const DISTRIBUTION_KEY_2 = "handover/55555555-5555-4555-8555-555555555555.jpg";
const PICKUP_AT = new Date("2026-11-13T08:00:00.000Z");
const HANDOVER_AT = new Date("2026-11-13T09:00:00.000Z");
const DISTRIBUTION_AT_1 = new Date("2026-11-13T10:00:00.000Z");
const DISTRIBUTION_AT_2 = new Date("2026-11-13T11:00:00.000Z");

function emptyKeys(): DonationPhotoKeys {
  return { pickup: null, handover: null, distribution: [] };
}

class FakeDetailStore implements DonorDonationDetailStore {
  report: unknown = null;
  photoKeys: DonationPhotoKeys = emptyKeys();
  calls: [string, string][] = [];
  photoCalls: string[] = [];

  async findReport(donationId: string, donorId: string): Promise<unknown> {
    this.calls.push([donationId, donorId]);
    return this.report;
  }

  async findPhotoKeys(donationId: string): Promise<DonationPhotoKeys> {
    this.photoCalls.push(donationId);
    return this.photoKeys;
  }
}

/** Signs by call order, so the returned URL never contains the storage key. */
class FakeStorage implements DonorDonationDetailStorage {
  calls: { key: string; seconds: number }[] = [];
  failKeys = new Set<string>();
  /** Keys whose signing never answers, to prove the deadline. */
  hangKeys = new Set<string>();

  async getSignedUrl(key: string, seconds = 300): Promise<string> {
    this.calls.push({ key, seconds });
    if (this.failKeys.has(key)) throw new Error(`signing failed for ${key}`);
    if (this.hangKeys.has(key)) return new Promise<string>(() => {});
    return `https://signed.example/photo/${this.calls.length}?token=fake`;
  }
}

function report(overrides: Record<string, unknown> = {}) {
  return {
    generated_at: "2026-11-13T09:00:00.000Z",
    donation: { id: DONATION_ID, food_name: "Chicken adobo", status: "POSTED" },
    donor: { name: "Test Bakery", donor_type: "ESTABLISHMENT" },
    volunteer: { first_name: "Ana", phone: "+639171111111" },
    timeline: [],
    ...overrides,
  };
}

describe("getDonorDonationDetail", () => {
  it("returns the report and sends the donation id and the donor id to the store", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(store.calls).toEqual([[DONATION_ID, DONOR_ID]]);
    expect(result).toEqual({
      ok: true,
      report: report(),
      photos: { pickup: null, handover: null, distribution: [] },
    });
    // A report that never had the two Admin-only keys comes back exactly as before.
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.report).not.toHaveProperty("assignments");
      expect(result.report).not.toHaveProperty("incidents");
    }
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
  ])("answers NOT_FOUND when the store returns %s", async (_label, value) => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = value;

    expect(
      await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID }),
    ).toEqual({ ok: false, error: "NOT_FOUND" });
    // Neither the photos read nor signing runs for a missing or foreign donation.
    expect(store.photoCalls).toEqual([]);
    expect(storage.calls).toEqual([]);
  });

  it.each([
    ["a string", "not a report"],
    ["an array", []],
    ["no donation key", { donor: { name: "Test Bakery" } }],
    ["no status", { donation: { id: DONATION_ID } }],
    ["a non-string status", { donation: { id: DONATION_ID, status: 7 } }],
    [
      "a report for a different donation",
      { donation: { id: "22222222-2222-4222-8222-222222222222", status: "POSTED" } },
    ],
  ])("throws for a malformed report: %s", async (_label, malformed) => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = malformed;

    await expect(
      getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID }),
    ).rejects.toThrow("The donation report has an unexpected shape.");
    expect(store.photoCalls).toEqual([]);
    expect(storage.calls).toEqual([]);
  });

  it("removes note and metadata from every timeline entry and keeps type, from, to, at", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report({
      timeline: [
        {
          type: "POSTED",
          from: "SCREENED",
          to: "POSTED",
          at: "2026-11-13T08:00:00.000Z",
          note: "internal admin note",
          metadata: { volunteerId: "volunteer-1" },
        },
        {
          type: "ASSIGNED",
          from: "ACCEPTED",
          to: "ASSIGNED",
          at: "2026-11-13T09:00:00.000Z",
          note: null,
          metadata: null,
        },
      ],
    });

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.report.timeline).toEqual([
        { type: "POSTED", from: "SCREENED", to: "POSTED", at: "2026-11-13T08:00:00.000Z" },
        { type: "ASSIGNED", from: "ACCEPTED", to: "ASSIGNED", at: "2026-11-13T09:00:00.000Z" },
      ]);
      const returned = JSON.stringify(result.report);
      expect(returned).not.toContain("internal admin note");
      expect(returned).not.toContain("volunteerId");
    }
  });

  it("removes assignments and incidents even when the function returns them", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    // What the report would look like if the function stopped gating both by role.
    store.report = report({
      assignments: [
        { volunteer_name: "Ana Cruz", assigned_at: "2026-11-13T09:30:00.000Z", ended_at: null },
      ],
      incidents: [
        { id: "incident-1", title: "Broken container", reported_at: "2026-11-13T10:00:00.000Z" },
      ],
    });

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.report).not.toHaveProperty("assignments");
      expect(result.report).not.toHaveProperty("incidents");
      const returned = JSON.stringify(result.report);
      for (const secret of ["Ana Cruz", "incident-1", "Broken container", "assignments", "incidents"]) {
        expect(returned).not.toContain(secret);
      }
    }
  });

  it("removes assignments and incidents when the function returns them as null", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report({ assignments: null, incidents: null });

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.report).not.toHaveProperty("assignments");
      expect(result.report).not.toHaveProperty("incidents");
    }
  });

  it("keeps every other report key unchanged", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    const stored = report({
      pickup: {
        address: "12 Mabini St, Quezon City",
        pickup_start: "2026-11-14T08:00:00.000Z",
        pickup_end: "2026-11-14T10:00:00.000Z",
      },
      distribution: { entries: [{ notes: "Handled with care" }], unusable: [] },
      impact: { portions_donated: 25, portions_distributed: 25, portions_unusable: 0, people_served: 20 },
      assignments: [{ volunteer_name: "Ana Cruz", assigned_at: "2026-11-13T09:30:00.000Z" }],
      incidents: [{ id: "incident-1", title: "Broken container" }],
      timeline: [
        { type: "POSTED", from: "SCREENED", to: "POSTED", at: "2026-11-13T08:00:00.000Z", note: "hidden" },
      ],
    });
    store.report = stored;

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    // Everything survives except the two Admin-only keys and the timeline's note.
    const expected: Record<string, unknown> = { ...stored };
    delete expected.assignments;
    delete expected.incidents;
    expected.timeline = [
      { type: "POSTED", from: "SCREENED", to: "POSTED", at: "2026-11-13T08:00:00.000Z" },
    ];

    expect(result).toEqual({
      ok: true,
      report: expected,
      photos: { pickup: null, handover: null, distribution: [] },
    });
  });

  it("returns a report without a timeline unchanged", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    const stored = {
      generated_at: "2026-11-13T09:00:00.000Z",
      donation: { id: DONATION_ID, food_name: "Chicken adobo", status: "POSTED" },
      donor: { name: "Test Bakery", donor_type: "ESTABLISHMENT" },
    };
    store.report = stored;

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(result).toEqual({
      ok: true,
      report: stored,
      photos: { pickup: null, handover: null, distribution: [] },
    });
  });

  it("leaves a timeline that is not an array untouched", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    const stored = report({ timeline: "not-an-array" });
    store.report = stored;

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(result).toEqual({
      ok: true,
      report: stored,
      photos: { pickup: null, handover: null, distribution: [] },
    });
  });

  it("signs every stored photo with the default lifetime, in list order", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();
    store.photoKeys = {
      pickup: { key: PICKUP_KEY, uploadedAt: PICKUP_AT },
      handover: { key: HANDOVER_KEY, uploadedAt: HANDOVER_AT },
      distribution: [
        { key: DISTRIBUTION_KEY_1, uploadedAt: DISTRIBUTION_AT_1 },
        { key: DISTRIBUTION_KEY_2, uploadedAt: DISTRIBUTION_AT_2 },
      ],
    };

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(store.photoCalls).toEqual([DONATION_ID]);
    expect(storage.calls).toEqual([
      { key: PICKUP_KEY, seconds: 300 },
      { key: HANDOVER_KEY, seconds: 300 },
      { key: DISTRIBUTION_KEY_1, seconds: 300 },
      { key: DISTRIBUTION_KEY_2, seconds: 300 },
    ]);
    expect(result).toEqual({
      ok: true,
      report: report(),
      photos: {
        pickup: {
          url: "https://signed.example/photo/1?token=fake",
          uploadedAt: PICKUP_AT.toISOString(),
        },
        handover: {
          url: "https://signed.example/photo/2?token=fake",
          uploadedAt: HANDOVER_AT.toISOString(),
        },
        distribution: [
          {
            url: "https://signed.example/photo/3?token=fake",
            uploadedAt: DISTRIBUTION_AT_1.toISOString(),
          },
          {
            url: "https://signed.example/photo/4?token=fake",
            uploadedAt: DISTRIBUTION_AT_2.toISOString(),
          },
        ],
      },
    });
  });

  it("does not call storage when the donation has no photos", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    expect(storage.calls).toEqual([]);
    expect(result).toEqual({
      ok: true,
      report: report(),
      photos: { pickup: null, handover: null, distribution: [] },
    });
  });

  it("leaves out a photo that fails to sign and still returns the rest", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();
    store.photoKeys = {
      pickup: { key: PICKUP_KEY, uploadedAt: PICKUP_AT },
      handover: { key: HANDOVER_KEY, uploadedAt: HANDOVER_AT },
      distribution: [
        { key: DISTRIBUTION_KEY_1, uploadedAt: DISTRIBUTION_AT_1 },
        { key: DISTRIBUTION_KEY_2, uploadedAt: DISTRIBUTION_AT_2 },
      ],
    };
    storage.failKeys = new Set([PICKUP_KEY, DISTRIBUTION_KEY_2]);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await getDonorDonationDetail(
        { store, storage },
        { donationId: DONATION_ID, donorId: DONOR_ID },
      );

      expect(result).toEqual({
        ok: true,
        report: report(),
        photos: {
          pickup: null,
          handover: {
            url: "https://signed.example/photo/2?token=fake",
            uploadedAt: HANDOVER_AT.toISOString(),
          },
          distribution: [
            {
              url: "https://signed.example/photo/3?token=fake",
              uploadedAt: DISTRIBUTION_AT_1.toISOString(),
            },
          ],
        },
      });
      // One log line per failed key, with the donation id and no key or message.
      expect(consoleError).toHaveBeenCalledTimes(2);
      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).not.toContain(PICKUP_KEY);
      expect(logged).not.toContain(DISTRIBUTION_KEY_2);
      expect(logged).not.toContain("signing failed");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("leaves out a photo whose signing stalls past the deadline and still returns the rest", async () => {
    vi.useFakeTimers();
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();
    store.photoKeys = {
      pickup: { key: PICKUP_KEY, uploadedAt: PICKUP_AT },
      handover: { key: HANDOVER_KEY, uploadedAt: HANDOVER_AT },
      distribution: [
        { key: DISTRIBUTION_KEY_1, uploadedAt: DISTRIBUTION_AT_1 },
        { key: DISTRIBUTION_KEY_2, uploadedAt: DISTRIBUTION_AT_2 },
      ],
    };
    storage.hangKeys = new Set([PICKUP_KEY]);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const pending = getDonorDonationDetail(
        { store, storage },
        { donationId: DONATION_ID, donorId: DONOR_ID },
      );
      await vi.advanceTimersByTimeAsync(PHOTO_SIGN_TIMEOUT_MS);
      const result = await pending;

      expect(result).toEqual({
        ok: true,
        report: report(),
        photos: {
          pickup: null,
          handover: {
            url: "https://signed.example/photo/2?token=fake",
            uploadedAt: HANDOVER_AT.toISOString(),
          },
          distribution: [
            {
              url: "https://signed.example/photo/3?token=fake",
              uploadedAt: DISTRIBUTION_AT_1.toISOString(),
            },
            {
              url: "https://signed.example/photo/4?token=fake",
              uploadedAt: DISTRIBUTION_AT_2.toISOString(),
            },
          ],
        },
      });
      // One log line for the stalled key: donation id and "timeout", never the key.
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).toContain("timeout");
      expect(logged).toContain(DONATION_ID);
      expect(logged).not.toContain(PICKUP_KEY);
    } finally {
      consoleError.mockRestore();
      vi.useRealTimers();
    }
  });

  it("leaves no deadline timer running when every photo signs in time", async () => {
    vi.useFakeTimers();
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();
    store.photoKeys = {
      pickup: { key: PICKUP_KEY, uploadedAt: PICKUP_AT },
      handover: { key: HANDOVER_KEY, uploadedAt: HANDOVER_AT },
      distribution: [{ key: DISTRIBUTION_KEY_1, uploadedAt: DISTRIBUTION_AT_1 }],
    };

    try {
      const result = await getDonorDonationDetail(
        { store, storage },
        { donationId: DONATION_ID, donorId: DONOR_ID },
      );

      expect(result).toMatchObject({ ok: true });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("never puts a storage key in the result", async () => {
    const store = new FakeDetailStore();
    const storage = new FakeStorage();
    store.report = report();
    store.photoKeys = {
      pickup: { key: PICKUP_KEY, uploadedAt: PICKUP_AT },
      handover: { key: HANDOVER_KEY, uploadedAt: HANDOVER_AT },
      distribution: [
        { key: DISTRIBUTION_KEY_1, uploadedAt: DISTRIBUTION_AT_1 },
        { key: DISTRIBUTION_KEY_2, uploadedAt: DISTRIBUTION_AT_2 },
      ],
    };

    const result = await getDonorDonationDetail({ store, storage }, { donationId: DONATION_ID, donorId: DONOR_ID });

    const returned = JSON.stringify(result);
    for (const key of [PICKUP_KEY, HANDOVER_KEY, DISTRIBUTION_KEY_1, DISTRIBUTION_KEY_2]) {
      expect(returned).not.toContain(key);
    }
  });
});
