import { z } from "zod";
import { formatDateTime, formatWindow } from "@/app/(donor)/donor/donate/review-logic";

export const REQUEST_TIMEOUT_MS = 10_000;
export const PAGE_SIZE = 10;
export const REASON_MAX = 500;
/** The server refuses a longer search; the typed text is cut to the same length. */
export const SEARCH_MAX = 100;
/** Wait this long after the last keystroke before asking the server. */
export const QUEUE_SEARCH_DEBOUNCE_MS = 300;
/** A prefetched page is used only while it is younger than this. */
export const QUEUE_PREFETCH_TTL_MS = 60_000;
/** The select's value when every category is shown. */
export const ALL_CATEGORIES = "all";

/** The static page's sentence; also shown when a refusal says the row was already handled. */
export const NOTICE =
  "If another staff member has already handled the donation, no duplicate acceptance is created. Refresh the queue.";

const DASH = "—";

/** One queue row as JSON arrives: AdminDonationQueueItem with ISO date strings. */
export type DonationQueueJson = {
  donationId: string;
  foodName: string;
  category: string;
  portions: number;
  donorName: string;
  donorType: string;
  pickupAddress: string | null;
  pickupStart: string | null;
  pickupEnd: string | null;
  postedAt: string | null;
};

const queueItemSchema = z.object({
  donationId: z.string(),
  foodName: z.string(),
  category: z.string(),
  portions: z.number(),
  donorName: z.string(),
  donorType: z.string(),
  pickupAddress: z.string().nullable(),
  pickupStart: z.string().nullable(),
  pickupEnd: z.string().nullable(),
  postedAt: z.string().nullable(),
});

/** One category the server offers in the filter; only the id and the name leave it. */
export type QueueCategory = { id: number; name: string };

const queueCategorySchema = z.object({ id: z.number().int(), name: z.string() });

const queueResponseSchema = z.object({
  donations: z.array(queueItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().nonnegative(),
  pageSize: z.number().int().nonnegative(),
  categories: z.array(queueCategorySchema),
});

/** One page of the queue, with the page the server actually served. */
export type DonationQueuePage = {
  rows: DonationQueueJson[];
  total: number;
  page: number;
  pageSize: number;
  categories: QueueCategory[];
};

/** The queue answer as one page, or null on any wrong shape. */
export function parseQueueResponse(body: unknown): DonationQueuePage | null {
  const parsed = queueResponseSchema.safeParse(body);
  if (!parsed.success) return null;
  return {
    rows: parsed.data.donations,
    total: parsed.data.total,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    categories: parsed.data.categories,
  };
}

/** The sort the Deadline toggle asks for. */
export type QueueOrder = "asc" | "desc";

/** Identity of one queue request: the normalised search, category, sort and page. */
export type QueueRequest = {
  search: string;
  category: string;
  order: QueueOrder;
  page: number;
};

/** The search as the server takes it: trimmed and cut to the first 100 characters. */
export function normalizeSearch(text: string): string {
  return text.trim().slice(0, SEARCH_MAX);
}

/** The queue URL for one request: a fixed page size and never the removed `limit`. */
export function buildQueueUrl(request: QueueRequest): string {
  const params = new URLSearchParams({
    page: String(request.page),
    pageSize: String(PAGE_SIZE),
    order: request.order,
  });
  const q = normalizeSearch(request.search);
  if (q !== "") params.set("q", q);
  if (request.category !== ALL_CATEGORIES) {
    params.set("foodCategoryId", request.category);
  }
  return `/api/admin/donations/queue?${params.toString()}`;
}

/** Identity of one request; two runs with the same key ask for the same rows. */
export function queueRequestKey(request: QueueRequest): string {
  return [
    normalizeSearch(request.search),
    request.category,
    request.order,
    String(request.page),
  ].join("\u0000");
}

/** The single-entry prefetch cache: the request it holds. */
export function queuePrefetchKey(request: QueueRequest): string {
  return `${queueRequestKey(request)}\u0000prefetch`;
}

/** True when the rows on screen were loaded for exactly this request. */
export function queueRequestMatches(
  loaded: QueueRequest | null,
  wanted: QueueRequest,
): boolean {
  return loaded !== null && queueRequestKey(loaded) === queueRequestKey(wanted);
}

/** Which empty state the loaded request earns; null when it has rows. */
export function emptyStateKind(
  request: QueueRequest,
  total: number,
): "queue" | "filters" | null {
  if (total > 0) return null;
  return normalizeSearch(request.search) === "" && request.category === ALL_CATEGORIES
    ? "queue"
    : "filters";
}

/** "4 Nov 2026 · 3:00–5:00 PM" in the browser time zone; a dash when either end is missing. */
export function windowLabel(
  start: string | null,
  end: string | null,
  timeZone?: string,
): string {
  if (start === null || end === null) return DASH;
  return formatWindow(start, end, timeZone) ?? DASH;
}

/**
 * Expiry is the pickup end: the schema has no expires_at column, so pickup_end is the
 * single source of truth. Shown in the same date and time format as the pickup label.
 */
export function expiryLabel(pickupEnd: string | null, timeZone?: string): string {
  if (pickupEnd === null) return DASH;
  return formatDateTime(pickupEnd, timeZone) ?? DASH;
}

/** The pickup address as text; a dash when the queue row has none. */
export function addressLabel(address: string | null): string {
  return address === null || address.trim() === "" ? DASH : address;
}

/** "All categories" plus the server's category ids as string values, in its order. */
export function buildCategoryOptions(
  categories: readonly QueueCategory[],
): { value: string; label: string }[] {
  return [{ value: ALL_CATEGORIES, label: "All categories" }].concat(
    categories.map((category) => ({ value: String(category.id), label: category.name })),
  );
}

/** At least 1, so the pager never gets zero pages. */
export function pageCount(total: number, pageSize: number = PAGE_SIZE): number {
  if (!Number.isFinite(total) || !Number.isFinite(pageSize) || pageSize < 1) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/** The requested page clamped to the pages that exist. */
export function safePage(page: number, total: number, pageSize: number = PAGE_SIZE): number {
  return Math.min(Math.max(1, page), pageCount(total, pageSize));
}

/** "Showing 1–10 of 24", from the server's page and total. */
export function summaryText(input: {
  page: number;
  total: number;
  pageSize?: number;
}): string {
  const size = input.pageSize ?? PAGE_SIZE;
  if (input.total === 0) return "Showing 0–0 of 0";
  const page = safePage(input.page, input.total, size);
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, input.total);
  return `Showing ${first}–${last} of ${input.total}`;
}

/** The decline reason after trimming; the same two messages the static dialog used. */
export type ReasonValidation =
  | { ok: true; reason: string }
  | { ok: false; message: string };

export function validateReason(raw: string): ReasonValidation {
  const text = raw.trim();
  if (text === "") return { ok: false, message: "A reason is required." };
  if (text.length > REASON_MAX) return { ok: false, message: "Use at most 500 characters." };
  return { ok: true, reason: text };
}

/**
 * What the screen shows for an Admin action's failure. The statuses are the ones
 * transitionErrorResponse produces: NOT_FOUND 404, FORBIDDEN_ACTOR 403,
 * INVALID_TRANSITION 409, VOLUNTEER_NOT_ACTIVE 422, otherwise 400; 401 is the
 * auth gate and 500 the action wrapper's internal error.
 */
export type TransitionFailureView = {
  tone: "warning" | "error";
  title: string;
  message: string;
  /** The loaded queue no longer agrees with the server, so it must be re-read. */
  reload: boolean;
  /** A refusal from the transition rules; false means an unexpected failure. */
  refusal: boolean;
};

export function transitionFailure(status: number): TransitionFailureView {
  if (status === 401) {
    return {
      tone: "error",
      title: "Not signed in",
      message: "Your session has expired. Sign in again.",
      reload: false,
      refusal: true,
    };
  }
  if (status === 403) {
    return {
      tone: "warning",
      title: "Not allowed",
      message: "Your account cannot handle this donation.",
      reload: false,
      refusal: true,
    };
  }
  if (status === 404) {
    return {
      tone: "warning",
      title: "Donation not found",
      message: "This donation no longer exists. The queue has been refreshed.",
      reload: true,
      refusal: true,
    };
  }
  if (status === 409) {
    return {
      tone: "warning",
      title: "Already handled",
      message: NOTICE,
      reload: true,
      refusal: true,
    };
  }
  if (status === 422) {
    return {
      tone: "warning",
      title: "Volunteer not active",
      message: "The volunteer on this donation is not active.",
      reload: false,
      refusal: true,
    };
  }
  if (status === 400) {
    return {
      tone: "error",
      title: "Request refused",
      message: "The request was not valid. Refresh the queue and try again.",
      reload: true,
      refusal: true,
    };
  }
  return {
    tone: "error",
    title: "Something went wrong",
    message: "The donation could not be updated. Please try again.",
    reload: false,
    refusal: false,
  };
}

export type ReportDetail = {
  expiry: string;
  packaging: string;
  allergens: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function namesText(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0) return "None declared";
  const names: string[] = [];
  for (const name of value) {
    if (typeof name !== "string" || name.trim() === "") return null;
    names.push(name);
  }
  return names.join(", ");
}

/**
 * The three lines the static card shows, read only from keys the ADMIN report
 * really has. Packaging: true "Packaging intact", false "Packaging not intact",
 * null or missing "Packaging not recorded". Allergens: [] "None declared"; a
 * missing key is "Not recorded", never an invented "None declared".
 */
export function reportDetail(report: unknown, timeZone?: string): ReportDetail {
  const root = asRecord(report);
  const pickup = root === null ? null : asRecord(root.pickup);
  const pickupEnd =
    pickup !== null && typeof pickup.pickup_end === "string" ? pickup.pickup_end : null;

  const checklist = root === null ? null : asRecord(root.safety_checklist);
  let packaging = "Packaging not recorded";
  if (checklist !== null && Object.hasOwn(checklist, "packaging_intact")) {
    if (checklist.packaging_intact === true) packaging = "Packaging intact";
    else if (checklist.packaging_intact === false) packaging = "Packaging not intact";
  }

  let allergens = "Not recorded";
  if (root !== null && Object.hasOwn(root, "allergens")) {
    const text = namesText(root.allergens);
    if (text !== null) allergens = text;
  }

  return { expiry: expiryLabel(pickupEnd, timeZone), packaging, allergens };
}
