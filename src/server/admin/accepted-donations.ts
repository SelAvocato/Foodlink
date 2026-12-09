import type {
  AdminAcceptedDonationItem,
  AdminAcceptedDonationsResponse,
} from "@/contracts/admin-accepted-donations";
import type { DonationStatus } from "@/contracts/enums";

/** What the Prisma store selects; the service re-checks status, deletion and time. */
export interface AcceptedDonationRow {
  donationId: string;
  foodName: string;
  portions: number;
  donorBusinessName: string | null;
  donorFullName: string;
  status: DonationStatus;
  pickupEnd: Date | null;
  deletedAt: Date | null;
}

/** One page request; the search is a name substring on the food or donor name. */
export interface AcceptedDonationsQuery {
  nameQuery?: string;
  skip: number;
  take: number;
}

/** One page of rows plus the total over the same filter. */
export interface AcceptedDonationsPage {
  rows: AcceptedDonationRow[];
  total: number;
}

export interface AcceptedDonationsStore {
  /** ACCEPTED, non-deleted donations still inside the pickup window, soonest first, one page. */
  findAcceptedDonations(now: Date, input: AcceptedDonationsQuery): Promise<AcceptedDonationsPage>;
}

type LiveRow = AcceptedDonationRow & { pickupEnd: Date };

function isLive(row: AcceptedDonationRow, now: Date): row is LiveRow {
  return (
    row.status === "ACCEPTED" &&
    row.deletedAt === null &&
    row.pickupEnd !== null &&
    row.pickupEnd.getTime() > now.getTime()
  );
}

/** Code-point order, so the tie-break does not depend on the runtime locale. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Thrown when the total kept shrinking across every read, so no page could be served. */
export class AcceptedDonationsChangedError extends Error {
  constructor() {
    super("The accepted donation list changed while it was being read");
    this.name = "AcceptedDonationsChangedError";
  }
}

/** At most this many store reads per request while the total keeps shrinking. */
const MAX_PAGE_READS = 3;

/** The last page that exists for a total, never below one. */
function lastPageOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * Admin-wide list, so there is no ownership check here: the route has already
 * verified the Admin role. The clock comes from the caller and is never read
 * inside the service, so tests can fix it. The expiry job moves ACCEPTED rows
 * past their pickup end to EXPIRED every 15 minutes, so an ACCEPTED row can
 * briefly be past its pickup end; the service re-checks the pickup end (and
 * status and deletion) so a misbehaving store cannot widen the list. The search
 * and the paging are done in the store; the service sorts the page the same way
 * and trims it to the page size. A page past the end is served as the last page,
 * and the response names the page actually returned.
 */
export async function listAcceptedDonations(
  deps: { store: AcceptedDonationsStore },
  input: { now: Date; q?: string; page: number; pageSize: number },
): Promise<AdminAcceptedDonationsResponse> {
  const take = input.pageSize;
  let page = input.page;
  let result = await deps.store.findAcceptedDonations(input.now, {
    nameQuery: input.q,
    skip: (page - 1) * take,
    take,
  });

  // The total can shrink between two reads, so every read re-checks the page against
  // the total it just returned. At most MAX_PAGE_READS reads are made.
  for (let reads = 1; reads < MAX_PAGE_READS; reads += 1) {
    const last = lastPageOf(result.total, take);
    if (page <= last) break;
    page = last;
    result = await deps.store.findAcceptedDonations(input.now, {
      nameQuery: input.q,
      skip: (page - 1) * take,
      take,
    });
  }
  if (page > lastPageOf(result.total, take)) {
    // Every read found fewer donations than its page needed. Never report a page that
    // was not read: the caller records it as loaded and would not ask for it again.
    throw new AcceptedDonationsChangedError();
  }

  const donations = result.rows
    .filter((row): row is LiveRow => isLive(row, input.now))
    .sort(
      (a, b) =>
        a.pickupEnd.getTime() - b.pickupEnd.getTime() || compareText(a.donationId, b.donationId),
    )
    .slice(0, take)
    .map(
      (row): AdminAcceptedDonationItem => ({
        donationId: row.donationId,
        foodName: row.foodName,
        portions: row.portions,
        // The fn_donation_report rule: business name when present, else full name.
        donorName: row.donorBusinessName ?? row.donorFullName,
        pickupEnd: row.pickupEnd,
      }),
    );

  return { donations, total: result.total, page, pageSize: take };
}
