import type { DonationPhotoKeys, DonorDonationDetailStore } from "@/server/donor/donation-detail";
import { prisma } from "@/server/db";

type ReportRow = { report: unknown };
type ImageRow = { storage_key: string; image_role: string };
type DistributionPhotoRow = { storage_key: string };

/**
 * Thin adapter over fn_donation_report. The viewer role is the literal DONOR in the
 * SQL, never a value from the request. The EXISTS clause is the ownership check: the
 * donation must exist, belong to this donor and not be soft-deleted, so a missing,
 * foreign or discarded donation returns no row at all. The function itself does not
 * check who the caller is, which is why the check sits in this statement.
 */
export const prismaDonationDetailStore: DonorDonationDetailStore = {
  async findReport(donationId, donorId) {
    // Two bound parameters; the role is fixed in the SQL.
    const rows = await prisma.$queryRaw<ReportRow[]>`
      SELECT fn_donation_report(${donationId}::uuid, 'DONOR'::user_role) AS report
      WHERE EXISTS (
        SELECT 1 FROM donations d
        WHERE d.id = ${donationId}::uuid AND d.donor_id = ${donorId}::uuid AND d.deleted_at IS NULL
      )`;

    return rows[0]?.report ?? null;
  },

  /**
   * The storage keys of the donation's stored photos. The service calls this only
   * after findReport's ownership check passed, so there is no second ownership check
   * here. Only active donation_images rows count; a retake soft-deletes the old row.
   * Distribution photos follow their entry's distributed_on, then their own
   * created_at and id, so the screen numbers them in the order they were recorded.
   */
  async findPhotoKeys(donationId): Promise<DonationPhotoKeys> {
    const [images, distributionPhotos] = await Promise.all([
      prisma.donation_images.findMany({
        where: {
          donation_id: donationId,
          deleted_at: null,
          image_role: { in: ["PICKUP_PHOTO", "HANDOVER_PROOF"] },
        },
        // Newest first: there is no unique index on either role, so if a retake ever
        // left two active rows the latest one is the photo the donor should see.
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        select: { storage_key: true, image_role: true },
      }),
      prisma.distribution_entry_photos.findMany({
        where: { distribution_entries: { donation_id: donationId } },
        orderBy: [
          { distribution_entries: { distributed_on: "asc" } },
          { created_at: "asc" },
          { id: "asc" },
        ],
        select: { storage_key: true },
      }),
    ]);

    return {
      pickup: firstKeyForRole(images, "PICKUP_PHOTO"),
      handover: firstKeyForRole(images, "HANDOVER_PROOF"),
      distribution: distributionPhotos.map((photo: DistributionPhotoRow) => photo.storage_key),
    };
  },
};

function firstKeyForRole(rows: ImageRow[], role: string): string | null {
  return rows.find((row) => row.image_role === role)?.storage_key ?? null;
}
