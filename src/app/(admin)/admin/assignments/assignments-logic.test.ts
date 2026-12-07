import { describe, expect, it } from "vitest";
import {
  assignFailure,
  availabilityLine,
  detailFailure,
  donationCode,
  isAwaitingAssignment,
  parseAcceptedListResponse,
  parseDetailResponse,
  parseDonationParam,
  parseVolunteersResponse,
  volunteerPageCount,
  volunteerSummary,
  type VolunteerView,
} from "./assignments-logic";

const DONATION_ID = "9fc03951-1111-4111-8111-111111111111";
const UTC = "UTC";

describe("donationCode", () => {
  it("writes the first 8 id characters, uppercased, after a hash", () => {
    expect(donationCode(DONATION_ID)).toBe("#9FC03951");
  });

  it("uppercases an already lower-case id", () => {
    expect(donationCode("abcdef12-3333-4444-8555-666677778888")).toBe("#ABCDEF12");
  });

  it("survives an id shorter than 8 characters", () => {
    expect(donationCode("abc")).toBe("#ABC");
  });
});

describe("parseDonationParam", () => {
  it("shows the list when the param is absent", () => {
    expect(parseDonationParam(undefined)).toEqual({ kind: "list" });
  });

  it("shows the detail for a lone uuid, lowercased", () => {
    expect(parseDonationParam(DONATION_ID.toUpperCase())).toEqual({
      kind: "detail",
      donationId: DONATION_ID,
    });
  });

  it("shows not-found for junk instead of falling back to the list", () => {
    expect(parseDonationParam("not-a-uuid")).toEqual({ kind: "not-found" });
  });

  it("shows not-found for an empty param", () => {
    expect(parseDonationParam("")).toEqual({ kind: "not-found" });
  });

  it("shows not-found for a repeated param", () => {
    expect(parseDonationParam([DONATION_ID, DONATION_ID])).toEqual({ kind: "not-found" });
  });
});

function volunteer(overrides: Partial<VolunteerView> = {}): VolunteerView {
  return {
    volunteerId: "11111111-1111-4111-8111-111111111111",
    fullName: "Ana Reyes",
    availability: "Weekday afternoons",
    ...overrides,
  };
}

describe("volunteerPageCount", () => {
  it("is at least one even with no rows", () => {
    expect(volunteerPageCount(0)).toBe(1);
  });

  it("rounds a partial last page up", () => {
    expect(volunteerPageCount(1)).toBe(1);
    expect(volunteerPageCount(10)).toBe(1);
    expect(volunteerPageCount(11)).toBe(2);
    expect(volunteerPageCount(24)).toBe(3);
  });

  it("honours a custom page size", () => {
    expect(volunteerPageCount(24, 25)).toBe(1);
    expect(volunteerPageCount(24, 5)).toBe(5);
  });

  it("falls back to one page on nonsense input", () => {
    expect(volunteerPageCount(-3)).toBe(1);
    expect(volunteerPageCount(24, 0)).toBe(1);
    expect(volunteerPageCount(Number.NaN)).toBe(1);
    expect(volunteerPageCount(24, Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe("volunteerSummary", () => {
  it("writes the first and last row of the page", () => {
    expect(volunteerSummary({ page: 1, total: 24 })).toBe("Showing 1–10 of 24");
    expect(volunteerSummary({ page: 2, total: 24 })).toBe("Showing 11–20 of 24");
  });

  it("stops the last page at the total", () => {
    expect(volunteerSummary({ page: 3, total: 24 })).toBe("Showing 21–24 of 24");
  });

  it("writes zeros when nothing matches", () => {
    expect(volunteerSummary({ page: 1, total: 0 })).toBe("Showing 0–0 of 0");
  });

  it("clamps a page past the end to the last page", () => {
    expect(volunteerSummary({ page: 9, total: 24 })).toBe("Showing 21–24 of 24");
  });

  it("uses the given page size", () => {
    expect(volunteerSummary({ page: 2, total: 24, pageSize: 5 })).toBe("Showing 6–10 of 24");
  });
});

describe("availabilityLine", () => {
  it("shows only Active when availability is null", () => {
    expect(availabilityLine(null)).toBe("Active");
  });

  it("shows only Active when availability is blank", () => {
    expect(availabilityLine("   ")).toBe("Active");
  });

  it("keeps the static line when availability has a value", () => {
    expect(availabilityLine("Weekends")).toBe("Active · Availability: Weekends");
  });
});

describe("parseAcceptedListResponse", () => {
  const item = {
    donationId: DONATION_ID,
    foodName: "Test bread",
    portions: 24,
    donorName: "Test Donor",
    pickupEnd: "2026-11-04T15:30:00.000Z",
  };

  const pageBody = {
    donations: [item],
    total: 1,
    page: 1,
    pageSize: 10,
  };

  it("parses one page with a code, a formatted end and the server's paging", () => {
    expect(parseAcceptedListResponse(pageBody, UTC)).toEqual({
      rows: [
        {
          donationId: DONATION_ID,
          code: "#9FC03951",
          foodName: "Test bread",
          portions: 24,
          donorName: "Test Donor",
          pickupEnd: "4 Nov 2026, 3:30 PM",
        },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
    });
  });

  it("accepts an empty page", () => {
    expect(
      parseAcceptedListResponse({ donations: [], total: 0, page: 1, pageSize: 10 }),
    ).toEqual({
      rows: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
  });

  it("refuses a missing key", () => {
    const missingDonor = { ...item };
    delete (missingDonor as Partial<typeof item>).donorName;
    expect(parseAcceptedListResponse({ ...pageBody, donations: [missingDonor] })).toBeNull();

    for (const key of ["total", "page", "pageSize"] as const) {
      const missing = { ...pageBody };
      delete (missing as Partial<typeof pageBody>)[key];
      expect(parseAcceptedListResponse(missing)).toBeNull();
    }
  });

  it("refuses a wrong type or an out-of-range number", () => {
    expect(
      parseAcceptedListResponse({ ...pageBody, donations: [{ ...item, portions: "24" }] }),
    ).toBeNull();
    expect(parseAcceptedListResponse({ ...pageBody, donations: "none" })).toBeNull();
    expect(parseAcceptedListResponse({ ...pageBody, total: -1 })).toBeNull();
    expect(parseAcceptedListResponse({ ...pageBody, total: 1.5 })).toBeNull();
    expect(parseAcceptedListResponse({ ...pageBody, page: 0 })).toBeNull();
    expect(parseAcceptedListResponse({ ...pageBody, pageSize: 0 })).toBeNull();
  });

  it("refuses the old body without the page fields", () => {
    expect(parseAcceptedListResponse({ donations: [item] })).toBeNull();
    expect(parseAcceptedListResponse({ donations: [] })).toBeNull();
  });

  it("passes the served page through without clamping it", () => {
    expect(parseAcceptedListResponse({ ...pageBody, total: 25, page: 2 }, UTC)?.page).toBe(2);
    expect(parseAcceptedListResponse({ ...pageBody, total: 5, page: 9 }, UTC)?.page).toBe(9);
  });

  it("refuses a body that is not the page shape", () => {
    expect(parseAcceptedListResponse(null)).toBeNull();
    expect(parseAcceptedListResponse("nope")).toBeNull();
    expect(parseAcceptedListResponse([pageBody])).toBeNull();
  });
});

describe("parseVolunteersResponse", () => {
  const row = volunteer();
  const pageBody = {
    volunteers: [row, { ...row, availability: null }],
    total: 24,
    page: 2,
    pageSize: 10,
  };

  it("parses one page with its total, served page and page size", () => {
    expect(parseVolunteersResponse(pageBody)).toEqual(pageBody);
  });

  it("accepts an empty page", () => {
    expect(parseVolunteersResponse({ volunteers: [], total: 0, page: 1, pageSize: 10 })).toEqual({
      volunteers: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
  });

  it("refuses a missing key", () => {
    const missingName = { ...row };
    delete (missingName as Partial<typeof row>).fullName;
    expect(parseVolunteersResponse({ ...pageBody, volunteers: [missingName] })).toBeNull();

    for (const key of ["total", "page", "pageSize"] as const) {
      const missing = { ...pageBody };
      delete (missing as Partial<typeof pageBody>)[key];
      expect(parseVolunteersResponse(missing)).toBeNull();
    }
  });

  it("refuses a wrong type or an out-of-range number", () => {
    expect(
      parseVolunteersResponse({ ...pageBody, volunteers: [{ ...row, availability: 5 }] }),
    ).toBeNull();
    expect(parseVolunteersResponse({ ...pageBody, volunteers: null })).toBeNull();
    expect(parseVolunteersResponse({ ...pageBody, total: -1 })).toBeNull();
    expect(parseVolunteersResponse({ ...pageBody, total: 1.5 })).toBeNull();
    expect(parseVolunteersResponse({ ...pageBody, page: 0 })).toBeNull();
    expect(parseVolunteersResponse({ ...pageBody, pageSize: 0 })).toBeNull();
  });

  it("refuses the old body without the page fields", () => {
    expect(parseVolunteersResponse({ volunteers: [row] })).toBeNull();
    expect(parseVolunteersResponse({ volunteers: [] })).toBeNull();
  });

  it("refuses a body that is not the page shape", () => {
    expect(parseVolunteersResponse(null)).toBeNull();
    expect(parseVolunteersResponse("nope")).toBeNull();
    expect(parseVolunteersResponse([pageBody])).toBeNull();
  });
});

describe("parseDetailResponse", () => {
  const report = {
    donation: {
      id: DONATION_ID,
      food_name: "Test bread",
      category: "Bakery",
      portions: 24,
      status: "ACCEPTED",
      posted_at: "2026-11-03T08:00:00.000Z",
      accepted_at: "2026-11-03T09:00:00.000Z",
      closed_at: null,
    },
    donor: {
      user_id: "44444444-4444-4444-8444-444444444444",
      name: "Test Donor",
      full_name: "Donor Person",
      donor_type: "ESTABLISHMENT",
      phone: "09171234567",
    },
    pickup: {
      address: "10 Market Road, Quezon City",
      pickup_start: "2026-11-04T07:00:00.000Z",
      pickup_end: "2026-11-04T09:00:00.000Z",
    },
  };

  it("parses the header card with formatted window and end", () => {
    expect(parseDetailResponse(report, UTC)).toEqual({
      foodName: "Test bread",
      donorName: "Test Donor",
      portions: 24,
      address: "10 Market Road, Quezon City",
      window: "4 Nov 2026 · 7:00–9:00 AM",
      pickupEnd: "4 Nov 2026, 9:00 AM",
      status: "ACCEPTED",
      hasPickup: true,
    });
  });

  it("never carries the donor phone into the view model", () => {
    const view = parseDetailResponse(report, UTC);
    expect(view).not.toBeNull();
    expect(JSON.stringify(view)).not.toContain("09171234567");
    expect(Object.hasOwn(view as object, "phone")).toBe(false);
    expect(Object.hasOwn(view as object, "donor")).toBe(false);
  });

  it("shows dashes and drops the strip when pickup is null", () => {
    expect(parseDetailResponse({ ...report, pickup: null }, UTC)).toEqual({
      foodName: "Test bread",
      donorName: "Test Donor",
      portions: 24,
      address: "—",
      window: "—",
      pickupEnd: "—",
      status: "ACCEPTED",
      hasPickup: false,
    });
  });

  it("refuses a missing key", () => {
    const missing = { ...report };
    delete (missing as Partial<typeof report>).donor;
    expect(parseDetailResponse(missing)).toBeNull();
    const noFood = { ...report.donation };
    delete (noFood as Partial<typeof report.donation>).food_name;
    expect(parseDetailResponse({ ...report, donation: noFood })).toBeNull();
  });

  it("refuses a wrong type", () => {
    expect(parseDetailResponse({ ...report, donation: { ...report.donation, portions: "24" } })).toBeNull();
    expect(parseDetailResponse({ ...report, pickup: "soon" })).toBeNull();
  });

  it("refuses a body that is not an object", () => {
    expect(parseDetailResponse(null)).toBeNull();
    expect(parseDetailResponse("report")).toBeNull();
    expect(parseDetailResponse([])).toBeNull();
  });
});

describe("isAwaitingAssignment", () => {
  it("accepts only ACCEPTED", () => {
    expect(isAwaitingAssignment("ACCEPTED")).toBe(true);
  });

  it("refuses every other status", () => {
    expect(isAwaitingAssignment("ASSIGNED")).toBe(false);
    expect(isAwaitingAssignment("POSTED")).toBe(false);
    expect(isAwaitingAssignment("CLOSED")).toBe(false);
    expect(isAwaitingAssignment("WEIRD_STATUS")).toBe(false);
  });
});

describe("detailFailure", () => {
  it("treats only a 404 as not found", () => {
    expect(detailFailure(404)).toBe("not-found");
  });

  it("treats every other refusal as a retryable error", () => {
    expect(detailFailure(400)).toBe("error");
    expect(detailFailure(401)).toBe("error");
    expect(detailFailure(403)).toBe("error");
    expect(detailFailure(500)).toBe("error");
  });

  it("treats a network failure, timeout or bad body (no status) as a retryable error", () => {
    expect(detailFailure(null)).toBe("error");
  });
});

describe("assignFailure", () => {
  it("maps 422 to the inactive-volunteer message with a volunteer reload", () => {
    const view = assignFailure(422);
    expect(view.tone).toBe("warning");
    expect(view.title).toBe("Volunteer not available");
    expect(view.message).toContain("no longer active");
    expect(view.action).toBe("reload-volunteers");
  });

  it("maps 409 to the changed-donation message with a detail reload", () => {
    const view = assignFailure(409);
    expect(view.tone).toBe("warning");
    expect(view.title).toBe("Donation changed");
    expect(view.message).toContain("pickup window has passed");
    expect(view.action).toBe("reload-detail");
  });

  it("maps 404 to a not-found refusal with no follow-up", () => {
    const view = assignFailure(404);
    expect(view.tone).toBe("warning");
    expect(view.title).toBe("Donation not found");
    expect(view.message).toContain("could not be found");
    expect(view.action).toBe("none");
  });

  it("maps 401 and 403 to the generic save failure", () => {
    for (const status of [401, 403]) {
      const view = assignFailure(status);
      expect(view.tone).toBe("error");
      expect(view.title).toBe("Assignment not saved");
      expect(view.message).toContain("could not be saved");
      expect(view.action).toBe("none");
    }
  });

  it("maps 400, 500 and any other status to the generic save failure", () => {
    for (const status of [400, 500, 0]) {
      const view = assignFailure(status);
      expect(view.tone).toBe("error");
      expect(view.title).toBe("Assignment not saved");
      expect(view.message).toContain("Try again");
      expect(view.action).toBe("none");
    }
  });
});
