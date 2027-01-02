import {
  donorDonationReportSchema,
  type DonorDonationPhoto,
  type DonorDonationPhotos,
  type DonorDonationReport,
} from "@/contracts/donor-donation-detail";
import { DEFAULT_SIGNED_URL_SECONDS, type Storage } from "@/lib/storage";
import { safeErrorSummary } from "@/lib/safe-error";

/** A stored photo's storage key and upload time; the key never leaves this service. */
export type StoredPhoto = { key: string; uploadedAt: Date };

/** The stored photos of a donation; keys never leave this service. */
export type DonationPhotoKeys = {
  pickup: StoredPhoto | null;
  handover: StoredPhoto | null;
  distribution: StoredPhoto[];
};

export type DonorDonationDetailStorage = Pick<Storage, "getSignedUrl">;

export interface DonorDonationDetailStore {
  /**
   * fn_donation_report's jsonb in DONOR mode for the donor's own donation, or null
   * when the donation does not exist, is soft-deleted or belongs to another donor
   * (the ownership check is in the same statement as the call).
   */
  findReport(donationId: string, donorId: string): Promise<unknown>;
  /**
   * The active PICKUP_PHOTO and HANDOVER_PROOF keys plus every distribution photo
   * key of the donation. Called only after findReport's ownership check passed.
   */
  findPhotoKeys(donationId: string): Promise<DonationPhotoKeys>;
}

export type DonorDonationDetailResult =
  | { ok: true; report: DonorDonationReport; photos: DonorDonationPhotos }
  | { ok: false; error: "NOT_FOUND" };

/**
 * The only two fields fn_donation_report builds for every viewer without filtering
 * them by role: note is the transition's eventNote and metadata is the transition
 * payload's metadata, so they can carry Admin notes and a volunteer id. assignments
 * and incidents are Admin-only in the function today (null for DONOR), and the
 * service deletes them so the route stays safe if the function changes. Everything
 * else stays exactly as the function built it.
 */
function withoutPrivateFields(report: DonorDonationReport): DonorDonationReport {
  const cleaned = { ...report };
  delete cleaned.assignments;
  delete cleaned.incidents;

  const timeline: unknown = cleaned.timeline;
  if (!Array.isArray(timeline)) return cleaned;
  return {
    ...cleaned,
    timeline: timeline.map((entry: unknown) => {
      if (typeof entry !== "object" || entry === null) return entry;
      return Object.fromEntries(
        Object.entries(entry).filter(([key]) => key !== "note" && key !== "metadata"),
      );
    }),
  };
}

/**
 * Longest wait for one signed URL. The tracking screen aborts the whole report at
 * 10 s, so a stalled signing call must give up well before that.
 */
export const PHOTO_SIGN_TIMEOUT_MS = 3_000;

class PhotoSignTimeoutError extends Error {
  constructor() {
    super("Photo signing timed out");
    this.name = "PhotoSignTimeoutError";
  }
}

/** getSignedUrl takes no AbortSignal, so the stalled call is only left behind. */
function withSignDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PhotoSignTimeoutError()), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/**
 * One failed or stalled signature must not stop the page: that photo is left out
 * and the log carries the donation id and a safe summary only, never the key or
 * the URL.
 */
async function signOrNull(
  deps: { storage: DonorDonationDetailStorage },
  donationId: string,
  stored: StoredPhoto | null,
  photo: "pickup" | "handover" | "distribution",
): Promise<DonorDonationPhoto | null> {
  if (stored === null) return null;
  try {
    const url = await withSignDeadline(
      deps.storage.getSignedUrl(stored.key, DEFAULT_SIGNED_URL_SECONDS),
      PHOTO_SIGN_TIMEOUT_MS,
    );
    return { url, uploadedAt: stored.uploadedAt.toISOString() };
  } catch (error) {
    console.error("Donor donation photo URL failed", {
      donationId,
      photo,
      ...(error instanceof PhotoSignTimeoutError
        ? { reason: "timeout" }
        : safeErrorSummary(error)),
    });
    return null;
  }
}

/** Signed URLs only: a failed URL is dropped, so no key ever reaches the response. */
async function signedPhotos(
  deps: { storage: DonorDonationDetailStorage },
  donationId: string,
  keys: DonationPhotoKeys,
): Promise<DonorDonationPhotos> {
  const [pickup, handover, distribution] = await Promise.all([
    signOrNull(deps, donationId, keys.pickup, "pickup"),
    signOrNull(deps, donationId, keys.handover, "handover"),
    Promise.all(
      keys.distribution.map((stored) => signOrNull(deps, donationId, stored, "distribution")),
    ),
  ]);

  return {
    pickup,
    handover,
    // A failed photo is gone from the list, so the screen numbers the rest 1..n.
    distribution: distribution.filter(
      (photo): photo is DonorDonationPhoto => photo !== null,
    ),
  };
}

/**
 * The donor's own donation detail. The ownership check lives in the store's SQL
 * (donor_id and deleted_at), so a missing, soft-deleted or foreign donation is the
 * same NOT_FOUND. The function does the privacy work for the DONOR viewer; this
 * service checks the minimum shape, removes the two unfiltered timeline fields,
 * deletes the Admin-only assignments and incidents keys, and passes everything else
 * through unchanged. The photos are read and signed only after that check passed.
 */
export async function getDonorDonationDetail(
  deps: { store: DonorDonationDetailStore; storage: DonorDonationDetailStorage },
  input: { donationId: string; donorId: string },
): Promise<DonorDonationDetailResult> {
  const report = await deps.store.findReport(input.donationId, input.donorId);
  if (report === null || report === undefined) return { ok: false, error: "NOT_FOUND" };

  const parsed = donorDonationReportSchema.safeParse(report);
  if (!parsed.success || parsed.data.donation.id !== input.donationId) {
    // Not a client error: the function and this route disagree, so fail loudly as a 500.
    throw new Error("The donation report has an unexpected shape.");
  }

  const keys = await deps.store.findPhotoKeys(input.donationId);
  const photos = await signedPhotos(deps, input.donationId, keys);

  return {
    ok: true,
    report: withoutPrivateFields(parsed.data),
    photos,
  };
}
