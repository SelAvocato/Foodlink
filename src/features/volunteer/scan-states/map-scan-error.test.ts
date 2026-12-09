import { describe, it, expect } from "vitest";
import { mapScanError } from "./map-scan-error";
import { DonationStatus } from "@/contracts/enums";

describe("mapScanError", () => {
  describe("pickup scan context", () => {
    it("maps 404 NOT_FOUND to qr_unverified", () => {
      const result = mapScanError({ status: 404, code: "NOT_FOUND" }, "pickup");
      expect(result).toBe("qr_unverified");
    });

    it("maps 409 INVALID_STATE to qr_unverified", () => {
      const result = mapScanError({ status: 409, code: "INVALID_STATE" }, "pickup");
      expect(result).toBe("qr_unverified");
    });

    it("maps 409 INVALID_STATE with PICKED_UP status to qr_unverified (token-scan returns 200 for PICKED_UP)", () => {
      const result = mapScanError(
        { status: 409, code: "INVALID_STATE", donationStatus: DonationStatus.PICKED_UP },
        "pickup",
      );
      expect(result).toBe("qr_unverified");
    });

    it("returns null for unknown error codes", () => {
      const result = mapScanError({ status: 400, code: "INVALID_REQUEST" }, "pickup");
      expect(result).toBeNull();
    });

    it("returns null for 500 errors", () => {
      const result = mapScanError({ status: 500, code: "INTERNAL_ERROR" }, "pickup");
      expect(result).toBeNull();
    });
  });

  describe("dropoff scan context", () => {
    it("maps 404 NOT_FOUND to qr_unverified", () => {
      const result = mapScanError({ status: 404, code: "NOT_FOUND" }, "dropoff");
      expect(result).toBe("qr_unverified");
    });

    it("maps 409 INVALID_STATE to qr_unverified", () => {
      const result = mapScanError({ status: 409, code: "INVALID_STATE" }, "dropoff");
      expect(result).toBe("qr_unverified");
    });

    it("maps 200 with alreadyScanned true to already_picked_up", () => {
      const result = mapScanError(
        { status: 200, code: "OK", alreadyScanned: true, scannedAt: "2026-11-26T10:00:00Z" },
        "dropoff",
      );
      expect(result).toBe("already_picked_up");
    });

    it("returns null for 200 without alreadyScanned", () => {
      const result = mapScanError({ status: 200, code: "OK", alreadyScanned: false }, "dropoff");
      expect(result).toBeNull();
    });

    it("returns null for unknown error codes", () => {
      const result = mapScanError({ status: 400, code: "INVALID_REQUEST" }, "dropoff");
      expect(result).toBeNull();
    });
  });

  describe("pickup_outcome context", () => {
    it("maps 409 SCREENING_BLOCKED to screening_flagged", () => {
      const result = mapScanError({ status: 409, code: "SCREENING_BLOCKED" }, "pickup_outcome");
      expect(result).toBe("screening_flagged");
    });

    it("maps 409 INVALID_STATE with PICKED_UP status to already_picked_up", () => {
      const result = mapScanError(
        { status: 409, code: "INVALID_STATE", donationStatus: DonationStatus.PICKED_UP },
        "pickup_outcome",
      );
      expect(result).toBe("already_picked_up");
    });

    it("maps 409 INVALID_STATE with other status to qr_unverified", () => {
      const result = mapScanError(
        { status: 409, code: "INVALID_STATE", donationStatus: DonationStatus.ASSIGNED },
        "pickup_outcome",
      );
      expect(result).toBe("qr_unverified");
    });

    it("maps 404 NOT_FOUND to qr_unverified", () => {
      const result = mapScanError({ status: 404, code: "NOT_FOUND" }, "pickup_outcome");
      expect(result).toBe("qr_unverified");
    });

    it("returns null for INSPECTION_REQUIRED", () => {
      const result = mapScanError({ status: 409, code: "INSPECTION_REQUIRED" }, "pickup_outcome");
      expect(result).toBeNull();
    });

    it("returns null for unknown error codes", () => {
      const result = mapScanError({ status: 400, code: "INVALID_REQUEST" }, "pickup_outcome");
      expect(result).toBeNull();
    });
  });
});