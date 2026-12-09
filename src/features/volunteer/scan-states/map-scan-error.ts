import { DonationStatus } from "@/contracts/enums";

export type ScanApiContext = "pickup" | "dropoff" | "pickup_outcome";

export type ScanApiError = {
  status: number;
  code: string;
  donationStatus?: DonationStatus;
  alreadyScanned?: boolean;
  scannedAt?: string;
};

export type ScanSafetyKind =
  | "qr_unverified"
  | "already_picked_up"
  | "screening_flagged"
  | "screening_review";

/**
 * Maps a scan API error to a safety notice kind.
 * Returns null for unknown or unmapped errors.
 *
 * @param error - The error response from a scan API call
 * @param context - Which scan API the error came from
 * @returns The safety notice kind, or null if not mapped
 */
export function mapScanError(error: ScanApiError, context: ScanApiContext): ScanSafetyKind | null {
  const { status, code, donationStatus, alreadyScanned } = error;

  // Pickup scan (/api/volunteer/scan or /api/volunteer/donations/[id]/scan)
  if (context === "pickup") {
    if (status === 404 && code === "NOT_FOUND") {
      return "qr_unverified";
    }
    if (status === 409 && code === "INVALID_STATE") {
      // The token-scan returns 200 for PICKED_UP, so INVALID_STATE here means
      // ASSIGNED/POSTED/ACCEPTED with expired window, or other invalid states.
      return "qr_unverified";
    }
    return null;
  }

  // Drop-off scan (/api/volunteer/donations/[id]/dropoff)
  if (context === "dropoff") {
    if (status === 404 && code === "NOT_FOUND") {
      return "qr_unverified";
    }
    if (status === 409 && code === "INVALID_STATE") {
      // INVALID_STATE at drop-off means the donation is not PICKED_UP.
      // DELIVERED returns 200 with alreadyScanned: true, so this is ASSIGNED/POSTED/etc.
      return "qr_unverified";
    }
    if (status === 200 && alreadyScanned === true) {
      // Already delivered - treat as already picked up for notice purposes
      return "already_picked_up";
    }
    return null;
  }

  // Pickup outcome (/api/volunteer/donations/[id]/pickup)
  if (context === "pickup_outcome") {
    if (status === 409 && code === "SCREENING_BLOCKED") {
      return "screening_flagged";
    }
    if (status === 409 && code === "INVALID_STATE") {
      if (donationStatus === DonationStatus.PICKED_UP) {
        return "already_picked_up";
      }
      // INVALID_STATE with other statuses (ASSIGNED, POSTED, etc.) means the QR
      // is not valid for this action (wrong stage, expired, etc.)
      return "qr_unverified";
    }
    if (status === 404 && code === "NOT_FOUND") {
      return "qr_unverified";
    }
    return null;
  }

  return null;
}