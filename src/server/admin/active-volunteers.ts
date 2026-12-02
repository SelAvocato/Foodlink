import type {
  AdminActiveVolunteerItem,
  AdminActiveVolunteersResponse,
} from "@/contracts/admin-active-volunteers";
import type { AccountStatus, Role } from "@/contracts/enums";

/** What the Prisma store selects; the service re-checks the assign conditions. */
export interface ActiveVolunteerRow {
  id: string;
  fullName: string;
  availability: string | null;
  role: Role;
  status: AccountStatus;
  deletedAt: Date | null;
}

/** One page request; the search is a name substring, nothing else. */
export interface ActiveVolunteersQuery {
  nameQuery?: string;
  skip: number;
  take: number;
}

/** One page of rows plus the total over the same filter. */
export interface ActiveVolunteersPage {
  rows: ActiveVolunteerRow[];
  total: number;
}

export interface ActiveVolunteersStore {
  /** ACTIVE, non-deleted volunteers ordered by full name then id, one page. */
  findActiveVolunteers(input: ActiveVolunteersQuery): Promise<ActiveVolunteersPage>;
}

/** Code-point order, so the list does not depend on the runtime locale. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Thrown when the total kept shrinking across every read, so no page could be served. */
export class ActiveVolunteersChangedError extends Error {
  constructor() {
    super("The active volunteer list changed while it was being read");
    this.name = "ActiveVolunteersChangedError";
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
 * verified the Admin role. The conditions are the ones transitionDonation checks
 * before an assignment (role VOLUNTEER, status ACTIVE, not soft-deleted); the
 * store filters them too and the service re-checks so a misbehaving store cannot
 * widen the list. The search and the paging are done in the store; the service
 * sorts the page the same way and trims it to the page size. A page past the end
 * is served as the last page, and the response names the page actually returned.
 */
export async function listActiveVolunteers(
  deps: { store: ActiveVolunteersStore },
  input: { q?: string; page: number; pageSize: number },
): Promise<AdminActiveVolunteersResponse> {
  const take = input.pageSize;
  let page = input.page;
  let result = await deps.store.findActiveVolunteers({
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
    result = await deps.store.findActiveVolunteers({
      nameQuery: input.q,
      skip: (page - 1) * take,
      take,
    });
  }
  if (page > lastPageOf(result.total, take)) {
    // Every read found fewer volunteers than its page needed. Never report a page that
    // was not read: the caller records it as loaded and would not ask for it again.
    throw new ActiveVolunteersChangedError();
  }

  const volunteers = result.rows
    .filter((row) => row.role === "VOLUNTEER" && row.status === "ACTIVE" && row.deletedAt === null)
    .sort((a, b) => compareText(a.fullName, b.fullName) || compareText(a.id, b.id))
    .slice(0, take)
    .map(
      (row): AdminActiveVolunteerItem => ({
        volunteerId: row.id,
        fullName: row.fullName,
        availability: row.availability,
      }),
    );

  return { volunteers, total: result.total, page, pageSize: take };
}
