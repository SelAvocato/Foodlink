import { describe, expect, it } from "vitest";
import {
  ALL_CATEGORIES,
  NOTICE,
  PAGE_SIZE,
  buildCategoryOptions,
  buildQueueUrl,
  emptyStateKind,
  expiryLabel,
  pageCount,
  parseQueueResponse,
  queuePrefetchKey,
  queueRequestKey,
  queueRequestMatches,
  reportDetail,
  safePage,
  summaryText,
  transitionFailure,
  validateReason,
  windowLabel,
  type DonationQueueJson,
  type QueueRequest,
} from "./donation-queue-logic";

function row(overrides: Partial<DonationQueueJson> = {}): DonationQueueJson {
  return {
    donationId: "11111111-1111-4111-8111-111111111111",
    foodName: "Test bread",
    category: "Bakery",
    portions: 24,
    donorName: "Test Donor",
    donorType: "ESTABLISHMENT",
    pickupAddress: "10 Market Road, Quezon City",
    pickupStart: "2026-11-04T15:00:00.000Z",
    pickupEnd: "2026-11-04T17:00:00.000Z",
    postedAt: "2026-11-03T08:00:00.000Z",
    ...overrides,
  };
}

function request(overrides: Partial<QueueRequest> = {}): QueueRequest {
  return { search: "", category: ALL_CATEGORIES, order: "asc", page: 1, ...overrides };
}

/** A well-formed queue answer to be broken one field at a time. */
function queueBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    donations: [row()],
    total: 1,
    page: 1,
    pageSize: 10,
    categories: [{ id: 3, name: "Bakery" }],
    ...overrides,
  };
}

describe("windowLabel", () => {
  it("writes one line for a window on the same day", () => {
    expect(windowLabel("2026-11-04T15:00:00.000Z", "2026-11-04T17:00:00.000Z", "UTC")).toBe(
      "4 Nov 2026 · 3:00–5:00 PM",
    );
  });

  it("writes both dates when the window crosses midnight", () => {
    expect(windowLabel("2026-11-04T23:00:00.000Z", "2026-11-05T01:00:00.000Z", "UTC")).toBe(
      "4 Nov 2026, 11:00 PM – 5 Nov 2026, 1:00 AM",
    );
  });

  it("shows a dash when either end is missing", () => {
    expect(windowLabel(null, "2026-11-04T17:00:00.000Z", "UTC")).toBe("—");
    expect(windowLabel("2026-11-04T15:00:00.000Z", null, "UTC")).toBe("—");
    expect(windowLabel(null, null, "UTC")).toBe("—");
  });

  it("shows a dash when a date cannot be read", () => {
    expect(windowLabel("not-a-date", "2026-11-04T17:00:00.000Z", "UTC")).toBe("—");
  });

  it("uses the given time zone", () => {
    // 16:00 UTC is 00:00 the next day in Manila.
    expect(windowLabel("2026-11-04T16:00:00.000Z", "2026-11-04T17:00:00.000Z", "Asia/Manila")).toBe(
      "5 Nov 2026 · 12:00–1:00 AM",
    );
  });
});

describe("expiryLabel", () => {
  it("formats the pickup end like the pickup label", () => {
    expect(expiryLabel("2026-11-04T10:00:00.000Z", "UTC")).toBe("4 Nov 2026, 10:00 AM");
  });

  it("shows a dash when the pickup end is missing or unreadable", () => {
    expect(expiryLabel(null, "UTC")).toBe("—");
    expect(expiryLabel("not-a-date", "UTC")).toBe("—");
  });
});

describe("buildQueueUrl", () => {
  function params(url: string): URLSearchParams {
    return new URL(url, "https://foodlink.test").searchParams;
  }

  it("sends the page, the fixed page size and the order", () => {
    const url = buildQueueUrl(request({ page: 4, order: "desc" }));
    expect(url.startsWith("/api/admin/donations/queue?")).toBe(true);
    const search = params(url);
    expect(search.get("page")).toBe("4");
    expect(search.get("pageSize")).toBe("10");
    expect(search.get("order")).toBe("desc");
    expect(search.get("q")).toBeNull();
    expect(search.get("foodCategoryId")).toBeNull();
  });

  it("trims the search and omits a blank one", () => {
    expect(params(buildQueueUrl(request({ search: "  bread  " }))).get("q")).toBe("bread");
    expect(params(buildQueueUrl(request({ search: "   " }))).get("q")).toBeNull();
  });

  it("cuts the search to the first 100 characters", () => {
    const search = params(buildQueueUrl(request({ search: "  " + "x".repeat(120) }))).get("q");
    expect(search).toBe("x".repeat(100));
  });

  it("sends a category id and omits every category", () => {
    expect(params(buildQueueUrl(request({ category: "7" }))).get("foodCategoryId")).toBe("7");
    expect(
      params(buildQueueUrl(request({ category: ALL_CATEGORIES }))).get("foodCategoryId"),
    ).toBeNull();
  });

  it("never sends the removed limit", () => {
    expect(params(buildQueueUrl(request())).get("limit")).toBeNull();
  });
});

describe("parseQueueResponse", () => {
  it("reads the whole page", () => {
    const body = {
      donations: [row()],
      total: 24,
      page: 2,
      pageSize: 10,
      categories: [
        { id: 3, name: "Bakery" },
        { id: 1, name: "Fresh produce" },
      ],
    };
    expect(parseQueueResponse(body)).toEqual({
      rows: [row()],
      total: 24,
      page: 2,
      pageSize: 10,
      categories: [
        { id: 3, name: "Bakery" },
        { id: 1, name: "Fresh produce" },
      ],
    });
  });

  it("accepts an empty page", () => {
    expect(parseQueueResponse(queueBody({ donations: [], total: 0, categories: [] }))).toEqual({
      rows: [],
      total: 0,
      page: 1,
      pageSize: 10,
      categories: [],
    });
  });

  it("refuses a body that is not an object", () => {
    for (const value of [null, undefined, "x", 5, []]) {
      expect(parseQueueResponse(value)).toBeNull();
    }
  });

  it("refuses a missing or unreadable donations list", () => {
    expect(
      parseQueueResponse({ total: 0, page: 1, pageSize: 10, categories: [] }),
    ).toBeNull();
    expect(parseQueueResponse(queueBody({ donations: "x" }))).toBeNull();
    expect(parseQueueResponse(queueBody({ donations: [{ ...row(), portions: "24" }] }))).toBeNull();
  });

  it("refuses a total, page or page size that is not a finite non-negative integer", () => {
    for (const field of ["total", "page", "pageSize"]) {
      for (const value of [-1, 1.5, "1", Number.NaN, Number.POSITIVE_INFINITY, null]) {
        expect(parseQueueResponse(queueBody({ [field]: value }))).toBeNull();
      }
    }
  });

  it("refuses categories that are not an array of an integer id and a name", () => {
    for (const categories of [
      "x",
      [{ id: 1.5, name: "Bakery" }],
      [{ id: "1", name: "Bakery" }],
      [{ id: 1, name: 5 }],
      [{ id: 1 }],
    ]) {
      expect(parseQueueResponse(queueBody({ categories }))).toBeNull();
    }
  });
});

describe("queueRequestKey", () => {
  it("is the same for the same request", () => {
    expect(queueRequestKey(request())).toBe(queueRequestKey(request()));
  });

  it("ignores spaces and characters past the 100-char cut", () => {
    expect(queueRequestKey(request({ search: "  bread  " }))).toBe(
      queueRequestKey(request({ search: "bread" })),
    );
    expect(queueRequestKey(request({ search: "x".repeat(101) }))).toBe(
      queueRequestKey(request({ search: "x".repeat(100) })),
    );
  });

  it("changes with each part of the request", () => {
    const base = queueRequestKey(request());
    for (const changed of [
      request({ search: "bread" }),
      request({ category: "3" }),
      request({ order: "desc" }),
      request({ page: 2 }),
    ]) {
      expect(queueRequestKey(changed)).not.toBe(base);
    }
  });
});

describe("queuePrefetchKey", () => {
  it("is not the request key it holds", () => {
    expect(queuePrefetchKey(request())).not.toBe(queueRequestKey(request()));
  });
});

describe("queueRequestMatches", () => {
  it("matches the request the rows were loaded for, after trimming", () => {
    expect(queueRequestMatches(request({ search: "bread" }), request({ search: " bread " }))).toBe(
      true,
    );
  });

  it("does not match without loaded rows or with any part changed", () => {
    expect(queueRequestMatches(null, request())).toBe(false);
    expect(queueRequestMatches(request(), request({ search: "bread" }))).toBe(false);
    expect(queueRequestMatches(request(), request({ category: "3" }))).toBe(false);
    expect(queueRequestMatches(request(), request({ order: "desc" }))).toBe(false);
    expect(queueRequestMatches(request(), request({ page: 2 }))).toBe(false);
  });
});

describe("emptyStateKind", () => {
  it("has no empty state when the server found rows", () => {
    expect(emptyStateKind(request(), 1)).toBeNull();
    expect(emptyStateKind(request({ search: "bread" }), 1)).toBeNull();
    expect(emptyStateKind(request({ category: "3" }), 1)).toBeNull();
  });

  it("earns the queue empty state only with no search and every category", () => {
    expect(emptyStateKind(request(), 0)).toBe("queue");
    expect(emptyStateKind(request({ search: "   " }), 0)).toBe("queue");
  });

  it("earns the filters empty state when a search or a category removed every row", () => {
    expect(emptyStateKind(request({ search: "bread" }), 0)).toBe("filters");
    expect(emptyStateKind(request({ category: "3" }), 0)).toBe("filters");
  });
});

describe("buildCategoryOptions", () => {
  it("starts with All categories and uses the category id as the value", () => {
    expect(
      buildCategoryOptions([
        { id: 3, name: "Bakery" },
        { id: 1, name: "Fresh produce" },
      ]),
    ).toEqual([
      { value: "all", label: "All categories" },
      { value: "3", label: "Bakery" },
      { value: "1", label: "Fresh produce" },
    ]);
  });

  it("offers only All categories when the server lists none", () => {
    expect(buildCategoryOptions([])).toEqual([{ value: "all", label: "All categories" }]);
  });
});

describe("paging", () => {
  it("counts the pages of the server total, never below 1", () => {
    expect(PAGE_SIZE).toBe(10);
    expect(pageCount(24)).toBe(3);
    expect(pageCount(20)).toBe(2);
    expect(pageCount(0)).toBe(1);
    expect(pageCount(24, 0)).toBe(1);
  });

  it("clamps a page to the pages that exist", () => {
    expect(safePage(9, 24)).toBe(3);
    expect(safePage(0, 24)).toBe(1);
    expect(safePage(2, 24)).toBe(2);
    expect(safePage(1, 0)).toBe(1);
  });

  it("writes the summary from the server's page and total", () => {
    expect(summaryText({ page: 1, total: 24 })).toBe("Showing 1–10 of 24");
    expect(summaryText({ page: 2, total: 24 })).toBe("Showing 11–20 of 24");
    expect(summaryText({ page: 3, total: 24 })).toBe("Showing 21–24 of 24");
    expect(summaryText({ page: 9, total: 24 })).toBe("Showing 21–24 of 24");
    expect(summaryText({ page: 1, total: 0 })).toBe("Showing 0–0 of 0");
    expect(summaryText({ page: 1, total: 24, pageSize: 5 })).toBe("Showing 1–5 of 24");
  });
});

describe("transitionFailure", () => {
  it("maps 409 to the notice sentence and asks for a reload", () => {
    const failure = transitionFailure(409);
    expect(failure.message).toBe(NOTICE);
    expect(failure.reload).toBe(true);
    expect(failure.refusal).toBe(true);
    expect(failure.tone).toBe("warning");
  });

  it("maps 404 to a reloading refusal", () => {
    const failure = transitionFailure(404);
    expect(failure.reload).toBe(true);
    expect(failure.refusal).toBe(true);
  });

  it("maps 403, 401 and 422 to refusals without a reload", () => {
    for (const status of [403, 401, 422]) {
      const failure = transitionFailure(status);
      expect(failure.refusal).toBe(true);
      expect(failure.reload).toBe(false);
      expect(failure.message).not.toBe("");
    }
  });

  it("maps 400 to a reloading refusal", () => {
    expect(transitionFailure(400).reload).toBe(true);
    expect(transitionFailure(400).refusal).toBe(true);
  });

  it("treats an unexpected status as a failure that keeps the dialog open", () => {
    for (const status of [500, 418]) {
      const failure = transitionFailure(status);
      expect(failure.refusal).toBe(false);
      expect(failure.reload).toBe(false);
      expect(failure.tone).toBe("error");
    }
  });
});

describe("validateReason", () => {
  it("refuses a blank or whitespace-only reason", () => {
    expect(validateReason("")).toEqual({ ok: false, message: "A reason is required." });
    expect(validateReason("   ")).toEqual({ ok: false, message: "A reason is required." });
  });

  it("returns the trimmed reason", () => {
    expect(validateReason("  Past the pickup window  ")).toEqual({
      ok: true,
      reason: "Past the pickup window",
    });
  });

  it("allows 500 characters and refuses 501", () => {
    expect(validateReason("x".repeat(500)).ok).toBe(true);
    expect(validateReason("x".repeat(501))).toEqual({
      ok: false,
      message: "Use at most 500 characters.",
    });
  });
});

describe("reportDetail", () => {
  function report(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      pickup: { pickup_end: "2026-11-04T18:00:00.000Z" },
      safety_checklist: { packaging_intact: true },
      allergens: ["Peanuts", "Soy"],
      ...overrides,
    };
  }

  it("reads expiry from pickup_end, and packaging and allergens from the report", () => {
    expect(reportDetail(report(), "UTC")).toEqual({
      expiry: "4 Nov 2026, 6:00 PM",
      packaging: "Packaging intact",
      allergens: "Peanuts, Soy",
    });
  });

  it("says packaging is not intact for false", () => {
    expect(reportDetail(report({ safety_checklist: { packaging_intact: false } }), "UTC").packaging)
      .toBe("Packaging not intact");
  });

  it("says packaging is not recorded for null, a missing key or no checklist", () => {
    expect(
      reportDetail(report({ safety_checklist: { packaging_intact: null } }), "UTC").packaging,
    ).toBe("Packaging not recorded");
    expect(reportDetail(report({ safety_checklist: {} }), "UTC").packaging).toBe(
      "Packaging not recorded",
    );
    expect(reportDetail(report({ safety_checklist: null }), "UTC").packaging).toBe(
      "Packaging not recorded",
    );
  });

  it("says None declared only for an empty allergens array", () => {
    expect(reportDetail(report({ allergens: [] }), "UTC").allergens).toBe("None declared");
    expect(reportDetail(report({ allergens: ["Milk"] }), "UTC").allergens).toBe("Milk");
  });

  it("does not call unreadable allergen entries an empty declaration", () => {
    expect(reportDetail(report({ allergens: [null] }), "UTC").allergens).toBe("Not recorded");
    expect(reportDetail(report({ allergens: [""] }), "UTC").allergens).toBe("Not recorded");
    expect(reportDetail(report({ allergens: ["Milk", 5] }), "UTC").allergens).toBe("Not recorded");
  });

  it("says allergens are not recorded when the key is missing", () => {
    const missing = report();
    delete missing.allergens;
    expect(reportDetail(missing, "UTC").allergens).toBe("Not recorded");
  });

  it("shows a dash when the pickup end is null", () => {
    expect(reportDetail(report({ pickup: { pickup_end: null } }), "UTC").expiry).toBe("—");
    expect(reportDetail(report({ pickup: null }), "UTC").expiry).toBe("—");
  });

  it("survives a body that is not an object", () => {
    expect(reportDetail(null, "UTC")).toEqual({
      expiry: "—",
      packaging: "Packaging not recorded",
      allergens: "Not recorded",
    });
  });
});
