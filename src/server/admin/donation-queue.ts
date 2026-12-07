import type {
  AdminDonationQueueItem,
  AdminDonationQueueResponse,
} from "@/contracts/admin-donation-queue";

/** One page request; the search is a name substring on the food or donor name. */
export interface AdminDonationQueueQuery {
  foodCategoryId: number | null;
  nameQuery?: string;
  order: "asc" | "desc";
  skip: number;
  take: number;
}

/** One page of rows plus the total and the categories over the same read. */
export interface AdminDonationQueuePage {
  rows: AdminDonationQueueItem[];
  total: number;
  categories: { id: number; name: string }[];
}

export interface AdminDonationQueueStore {
  /**
   * POSTED, unexpired, non-deleted donations through fn_admin_donation_queue, one
   * page in the requested direction. A null category means every category.
   */
  findDonationQueue(input: AdminDonationQueueQuery): Promise<AdminDonationQueuePage>;
}

export interface AdminDonationQueueInput {
  q?: string;
  foodCategoryId?: number;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}

/** Thrown when the total kept shrinking across every read, so no page could be served. */
export class DonationQueueChangedError extends Error {
  constructor() {
    super("The donation queue changed while it was being read");
    this.name = "DonationQueueChangedError";
  }
}

/** At most this many store reads per request while the total keeps shrinking. */
const MAX_PAGE_READS = 3;

/** The last page that exists for a total, never below one. */
function lastPageOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * Admin-wide queue, so there is no ownership check here: the route has already
 * verified the Admin role. The database function is the rule for status, expiry and
 * deletion; the store applies the search, the sort and the page window, and the
 * service re-checks the page against the total it just read. A page past the end is
 * served as the last page, and the response names the page actually returned.
 */
export async function listAdminDonationQueue(
  deps: { store: AdminDonationQueueStore },
  input: AdminDonationQueueInput,
): Promise<AdminDonationQueueResponse> {
  const take = input.pageSize;
  let page = input.page;
  const queryFor = (target: number): AdminDonationQueueQuery => ({
    foodCategoryId: input.foodCategoryId ?? null,
    nameQuery: input.q,
    order: input.order,
    skip: (target - 1) * take,
    take,
  });

  let result = await deps.store.findDonationQueue(queryFor(page));

  // The total can shrink between two reads, so every read re-checks the page against
  // the total it just returned. At most MAX_PAGE_READS reads are made.
  for (let reads = 1; reads < MAX_PAGE_READS; reads += 1) {
    const last = lastPageOf(result.total, take);
    if (page <= last) break;
    page = last;
    result = await deps.store.findDonationQueue(queryFor(page));
  }
  if (page > lastPageOf(result.total, take)) {
    // Every read found fewer donations than its page needed. Never report a page that
    // was not read: the caller records it as loaded and would not ask for it again.
    throw new DonationQueueChangedError();
  }

  // The store already pages, but slice again so a misbehaving store cannot widen the response.
  const donations = result.rows.slice(0, take).map(
    (row): AdminDonationQueueItem => ({
      donationId: row.donationId,
      foodName: row.foodName,
      category: row.category,
      portions: row.portions,
      donorName: row.donorName,
      donorType: row.donorType,
      // concat_ws returns "" when the joined address parts are all null.
      pickupAddress: row.pickupAddress === null || row.pickupAddress === "" ? null : row.pickupAddress,
      pickupStart: row.pickupStart,
      pickupEnd: row.pickupEnd,
      postedAt: row.postedAt,
    }),
  );

  return {
    donations,
    total: result.total,
    page,
    pageSize: take,
    categories: result.categories,
  };
}
