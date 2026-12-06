"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { DataTableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/shared/skeleton";
import {
  ACCEPTED_PAGE_SIZE,
  REQUEST_TIMEOUT_MS,
  VOLUNTEER_PAGE_SIZE,
  VOLUNTEER_PREFETCH_TTL_MS,
  VOLUNTEER_SEARCH_DEBOUNCE_MS,
  assignFailure,
  availabilityLine,
  detailFailure,
  donationCode,
  isAwaitingAssignment,
  parseAcceptedListResponse,
  parseDetailResponse,
  parseVolunteersResponse,
  volunteerPageCount,
  volunteerSummary,
  type AcceptedListPage,
  type AssignmentsRoute,
  type DetailView,
  type VolunteersPage,
} from "./assignments-logic";

type ListState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: AcceptedListPage; query: string };

type DetailState =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "error" }
  | { status: "ready"; detail: DetailView };

type VolunteersState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: VolunteersPage; query: string };

type Banner = {
  tone: "success" | "warning" | "error";
  title: string;
  message: string;
  action?: { label: string; onClick?: () => void; href?: string };
};

type DetailRead =
  | { kind: "ready"; detail: DetailView }
  | { kind: "not-found" }
  | { kind: "error" };

async function loadAcceptedList(
  query: string,
  page: number,
): Promise<AcceptedListPage | null> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(ACCEPTED_PAGE_SIZE),
  });
  if (query !== "") params.set("q", query);
  try {
    const response = await fetch(`/api/admin/donations/accepted?${params.toString()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return parseAcceptedListResponse((await response.json()) as unknown);
  } catch {
    return null;
  }
}

async function loadDetail(donationId: string): Promise<DetailRead> {
  try {
    const response = await fetch(`/api/admin/donations/${encodeURIComponent(donationId)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return { kind: detailFailure(response.status) };
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null) return { kind: detailFailure(null) };
    const report = (body as { report?: unknown }).report;
    const detail = parseDetailResponse(report);
    return detail === null ? { kind: detailFailure(null) } : { kind: "ready", detail };
  } catch {
    return { kind: detailFailure(null) };
  }
}

async function loadVolunteers(query: string, page: number): Promise<VolunteersPage | null> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(VOLUNTEER_PAGE_SIZE),
  });
  if (query !== "") params.set("q", query);
  try {
    const response = await fetch(`/api/admin/volunteers?${params.toString()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return parseVolunteersResponse((await response.json()) as unknown);
  } catch {
    return null;
  }
}

/** Identity of one volunteer request; the retry counter makes a retry a new one. */
function volunteerRequestKey(query: string, page: number, retry: number): string {
  return `${query}\u0000${page}\u0000${retry}`;
}

/** The single-entry prefetch cache: the search plus the page it holds. */
function volunteerPrefetchKey(query: string, page: number): string {
  return `${query}\u0000${page}\u0000prefetch`;
}

/** Identity of one accepted-list request; the retry counter makes a retry a new one. */
function acceptedRequestKey(query: string, page: number, retry: number): string {
  return `${query}\u0000${page}\u0000${retry}\u0000accepted`;
}

/** The single-entry accepted prefetch cache: the search plus the page it holds. */
function acceptedPrefetchKey(query: string, page: number): string {
  return `${query}\u0000${page}\u0000accepted-prefetch`;
}

export function AssignmentsView({ route }: { route: AssignmentsRoute }) {
  const router = useRouter();
  const isList = route.kind === "list";
  const donationId = route.kind === "detail" ? route.donationId : null;

  const [listState, setListState] = useState<ListState>({ status: "loading" });
  const [listRetry, setListRetry] = useState(0);
  const [listSearch, setListSearch] = useState("");
  const [debouncedListSearch, setDebouncedListSearch] = useState("");
  const [listPage, setListPage] = useState(1);
  const [listBusy, setListBusy] = useState(false);
  const [detailState, setDetailState] = useState<DetailState>({ status: "loading" });
  const [detailRetry, setDetailRetry] = useState(0);
  const [volunteersState, setVolunteersState] = useState<VolunteersState>({ status: "loading" });
  const [volunteersRetry, setVolunteersRetry] = useState(0);
  const [volunteersBusy, setVolunteersBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [assigned, setAssigned] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const listRun = useRef(0);
  const shownList = useRef<string | null>(null);
  const prefetchedList = useRef<{ key: string; data: AcceptedListPage; at: number } | null>(null);
  const detailRun = useRef(0);
  const volunteersRun = useRef(0);
  const shownVolunteers = useRef<string | null>(null);
  const prefetched = useRef<{ key: string; data: VolunteersPage; at: number } | null>(null);

  // The box updates at once; the request waits for a pause in typing.
  useEffect(() => {
    if (!isList || listSearch === debouncedListSearch) return;
    const timer = setTimeout(() => {
      setDebouncedListSearch(listSearch);
      setListPage(1);
    }, VOLUNTEER_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [isList, listSearch, debouncedListSearch]);

  // A new search, a retry or leaving the list makes a prefetched page unusable.
  useEffect(() => {
    prefetchedList.current = null;
    shownList.current = null;
  }, [isList, debouncedListSearch, listRetry]);

  useEffect(() => {
    if (!isList) return;

    const query = debouncedListSearch.trim();
    const requestedKey = acceptedRequestKey(query, listPage, listRetry);
    if (shownList.current === requestedKey) return;

    // Every run supersedes the replies and prefetches of the previous one.
    listRun.current += 1;
    const mine = listRun.current;

    function settle(data: AcceptedListPage) {
      shownList.current = acceptedRequestKey(query, data.page, listRetry);
      setListBusy(false);
      setListState({ status: "ready", data, query });
      if (data.page !== listPage) {
        // The server clamped the request: show its page and not fetch it again.
        setListPage(data.page);
        return;
      }
      const nextPage = data.page + 1;
      if (nextPage > volunteerPageCount(data.total, data.pageSize)) return;
      const nextKey = acceptedPrefetchKey(query, nextPage);
      const run = listRun.current;
      void loadAcceptedList(query, nextPage).then((next) => {
        if (listRun.current !== run || next === null) return;
        prefetchedList.current = { key: nextKey, data: next, at: Date.now() };
      });
    }

    const cachedKey = acceptedPrefetchKey(query, listPage);
    const cached = prefetchedList.current;
    if (cached !== null && cached.key === cachedKey) {
      prefetchedList.current = null;
      if (Date.now() - cached.at < VOLUNTEER_PREFETCH_TTL_MS) {
        settle(cached.data);
        return;
      }
    }

    setListBusy(true);
    void loadAcceptedList(query, listPage).then((data) => {
      if (listRun.current !== mine) return;
      if (data === null) {
        setListBusy(false);
        setListState({ status: "error" });
        return;
      }
      settle(data);
    });
    const runs = listRun;
    return () => {
      runs.current += 1;
    };
  }, [isList, debouncedListSearch, listPage, listRetry]);

  useEffect(() => {
    if (donationId === null) return;
    detailRun.current += 1;
    const mine = detailRun.current;
    void loadDetail(donationId).then((read) => {
      if (detailRun.current !== mine) return;
      setDetailState(
        read.kind === "ready" ? { status: "ready", detail: read.detail } : { status: read.kind },
      );
    });
    const runs = detailRun;
    return () => {
      runs.current += 1;
    };
  }, [donationId, detailRetry]);

  // The box updates at once; the request waits for a pause in typing.
  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
      setSelectedId(null);
    }, VOLUNTEER_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  // A new search, a retry or another donation makes a prefetched page unusable.
  useEffect(() => {
    prefetched.current = null;
    shownVolunteers.current = null;
  }, [donationId, debouncedSearch, volunteersRetry]);

  useEffect(() => {
    if (donationId === null) return;

    const query = debouncedSearch.trim();
    const requestedKey = volunteerRequestKey(query, page, volunteersRetry);
    if (shownVolunteers.current === requestedKey) return;

    // Every run supersedes the replies and prefetches of the previous one.
    volunteersRun.current += 1;
    const mine = volunteersRun.current;

    function settle(data: VolunteersPage) {
      shownVolunteers.current = volunteerRequestKey(query, data.page, volunteersRetry);
      setVolunteersBusy(false);
      setVolunteersState({ status: "ready", data, query });
      if (data.page !== page) {
        // The server clamped the request: show its page and not fetch it again.
        setSelectedId(null);
        setPage(data.page);
        return;
      }
      setSelectedId((current) =>
        current !== null && data.volunteers.some((row) => row.volunteerId === current)
          ? current
          : null,
      );
      const nextPage = data.page + 1;
      if (nextPage > volunteerPageCount(data.total, data.pageSize)) return;
      const nextKey = volunteerPrefetchKey(query, nextPage);
      const run = volunteersRun.current;
      void loadVolunteers(query, nextPage).then((next) => {
        if (volunteersRun.current !== run || next === null) return;
        prefetched.current = { key: nextKey, data: next, at: Date.now() };
      });
    }

    const cachedKey = volunteerPrefetchKey(query, page);
    const cached = prefetched.current;
    if (cached !== null && cached.key === cachedKey) {
      prefetched.current = null;
      if (Date.now() - cached.at < VOLUNTEER_PREFETCH_TTL_MS) {
        settle(cached.data);
        return;
      }
    }

    setVolunteersBusy(true);
    void loadVolunteers(query, page).then((data) => {
      if (volunteersRun.current !== mine) return;
      if (data === null) {
        setVolunteersBusy(false);
        setVolunteersState({ status: "error" });
        return;
      }
      settle(data);
    });
    const runs = volunteersRun;
    return () => {
      runs.current += 1;
    };
  }, [donationId, debouncedSearch, page, volunteersRetry]);

  const ready = detailState.status === "ready" ? detailState.detail : null;
  const awaiting = ready !== null && isAwaitingAssignment(ready.status);
  const displayStatus = ready === null ? "" : assigned ? "ASSIGNED" : ready.status;
  const detailCode = donationId === null ? "" : donationCode(donationId);
  const volunteers = volunteersState.status === "ready" ? volunteersState.data : null;
  // The search the shown rows were loaded for; the empty state follows it, not the live box.
  const volunteersQuery = volunteersState.status === "ready" ? volunteersState.query : "";
  // The rows on screen belong to the request that produced them. While a newer search or
  // page is typed or loading, picking a row or assigning would act on rows about to go.
  const volunteersPending =
    volunteers === null ||
    volunteersBusy ||
    search.trim() !== debouncedSearch.trim() ||
    volunteersQuery !== debouncedSearch.trim() ||
    volunteers.page !== page;
  const volunteerRows = volunteers === null ? [] : volunteers.volunteers;
  const volunteerTotal = volunteers === null ? 0 : volunteers.total;
  const volunteerPage = volunteers === null ? page : volunteers.page;
  const volunteerPageSize = volunteers === null ? VOLUNTEER_PAGE_SIZE : volunteers.pageSize;
  const volunteerPages = volunteerPageCount(volunteerTotal, volunteerPageSize);
  const summary = volunteerSummary({
    page: volunteerPage,
    total: volunteerTotal,
    pageSize: volunteerPageSize,
  });
  const accepted = listState.status === "ready" ? listState.data : null;
  // The search the shown rows were loaded for; the empty state follows it, not the live box.
  const acceptedQuery = listState.status === "ready" ? listState.query : "";
  const acceptedRows = accepted === null ? [] : accepted.rows;
  const acceptedTotal = accepted === null ? 0 : accepted.total;
  const acceptedPageShown = accepted === null ? listPage : accepted.page;
  const acceptedPageSize = accepted === null ? ACCEPTED_PAGE_SIZE : accepted.pageSize;
  const acceptedPageCount = volunteerPageCount(acceptedTotal, acceptedPageSize);
  const acceptedSummary = volunteerSummary({
    page: acceptedPageShown,
    total: acceptedTotal,
    pageSize: acceptedPageSize,
  });
  // The rows on screen belong to the request that produced them. While a newer search or
  // page is typed or loading, opening a row would act on rows about to go.
  const acceptedPending =
    accepted === null ||
    listBusy ||
    listSearch.trim() !== debouncedListSearch.trim() ||
    acceptedQuery !== debouncedListSearch.trim() ||
    accepted.page !== listPage;

  function retryList() {
    setListState({ status: "loading" });
    setListRetry((value) => value + 1);
  }

  function reloadDetail() {
    setSelectedId(null);
    setBanner(null);
    setDetailState({ status: "loading" });
    setDetailRetry((value) => value + 1);
  }

  function reloadVolunteers() {
    setSelectedId(null);
    setBanner(null);
    setVolunteersState({ status: "loading" });
    setVolunteersRetry((value) => value + 1);
  }

  /** A page change never keeps a row selected from the old page. */
  function changePage(next: number) {
    setSelectedId(null);
    setPage(next);
  }

  /** A list page change keeps the search; the open buttons wait for the new page. */
  function changeListPage(next: number) {
    setListPage(next);
  }

  async function assign() {
    if (donationId === null || selectedId === null || busy || assigned || volunteersPending || !awaiting) return;
    setBusy(true);
    setBanner(null);
    try {
      const response = await fetch(
        `/api/admin/donations/${encodeURIComponent(donationId)}/assign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ volunteerId: selectedId }),
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
      if (response.ok) {
        const chosen =
          volunteerRows.find((volunteer) => volunteer.volunteerId === selectedId) ?? null;
        setAssigned(true);
        setBanner({
          tone: "success",
          title: "Volunteer assigned",
          message:
            chosen === null
              ? "The volunteer was assigned to this donation."
              : `${chosen.fullName} was assigned to this donation.`,
          action: { label: "View donation queue", href: "/admin/donation-queue" },
        });
        return;
      }
      const failure = assignFailure(response.status);
      setBanner({
        tone: failure.tone,
        title: failure.title,
        message: failure.message,
        action:
          failure.action === "reload-detail"
            ? { label: "Reload", onClick: reloadDetail }
            : failure.action === "reload-volunteers"
              ? { label: "Reload volunteers", onClick: reloadVolunteers }
              : undefined,
      });
    } catch {
      const failure = assignFailure(0);
      setBanner({ tone: failure.tone, title: failure.title, message: failure.message });
    } finally {
      setBusy(false);
    }
  }

  if (route.kind === "not-found" || (route.kind === "detail" && detailState.status === "not-found")) {
    return (
      <div className="mx-auto w-full max-w-[1180px] space-y-4">
        <button
          type="button"
          onClick={() => router.push("/admin/assignments")}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Back to the list
        </button>
        <FeedbackBanner tone="error" title="Donation not found">
          We could not find this donation. It may have been removed.
        </FeedbackBanner>
      </div>
    );
  }

  if (route.kind === "list") {
    return (
      <div className="mx-auto w-full max-w-[1180px] space-y-6">
        <div>
          <h1 className="text-balance text-3xl font-semibold text-foreground">Assignments</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Accepted donations that still need a volunteer. Soonest pickup end first.
          </p>
        </div>
        <div className="rounded-2xl bg-card p-4 sm:p-6">
          {listState.status === "loading" ? (
            <DataTableSkeleton rows={5} columns={5} label="Loading assignments" />
          ) : listState.status === "error" ? (
            <FeedbackBanner
              tone="error"
              title="Could not load the assignments"
              action={{ label: "Try again", onClick: retryList }}
            >
              The accepted donations could not be loaded. Check your connection and try again.
            </FeedbackBanner>
          ) : (
            <>
              {acceptedTotal > 0 || acceptedQuery !== "" ? (
                <input
                  type="search"
                  value={listSearch}
                  onChange={(event) => setListSearch(event.target.value)}
                  placeholder="Search donations by food or donor name"
                  aria-label="Search donations by food or donor name"
                  maxLength={100}
                  className="mb-6 min-h-11 w-full rounded-lg bg-muted px-4 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              ) : null}
              {acceptedRows.length === 0 ? (
                acceptedQuery === "" ? (
                  <EmptyState
                    title="No donation is waiting for a volunteer"
                    description="Accepted donations that still need a volunteer will appear here."
                    action={
                      <Link
                        href="/admin/donation-queue"
                        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        View donation queue
                      </Link>
                    }
                  />
                ) : (
                  <EmptyState
                    title="No accepted donations match your search"
                    description="Try another food or donor name."
                  />
                )
              ) : (
                <>
                  <div className="space-y-3 md:hidden">
                    {acceptedRows.map((row) => (
                      <article key={row.donationId} className="rounded-xl border border-border p-4">
                        <p className="font-semibold text-foreground">{row.foodName}</p>
                        <p className="text-sm text-muted-foreground">{row.code}</p>
                        <dl className="mt-3 space-y-1 text-sm text-muted-foreground">
                          <div className="flex gap-2"><dt className="min-w-24 font-medium text-foreground">Donor</dt><dd>{row.donorName}</dd></div>
                          <div className="flex gap-2"><dt className="min-w-24 font-medium text-foreground">Portions</dt><dd>{row.portions}</dd></div>
                          <div className="flex gap-2"><dt className="min-w-24 font-medium text-foreground">Pickup ends</dt><dd>{row.pickupEnd}</dd></div>
                        </dl>
                        <Button
                          type="button"
                          disabled={acceptedPending}
                          onClick={() => router.push(`/admin/assignments?donation=${encodeURIComponent(row.donationId)}`)}
                          className="mt-4 min-h-11 w-full"
                        >
                          Assign
                        </Button>
                      </article>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead>
                        <tr className="text-muted-foreground">
                          <th className="px-4 py-3 font-medium">Donation</th>
                          <th className="px-4 py-3 font-medium">Donor</th>
                          <th className="px-4 py-3 font-medium">Portions</th>
                          <th className="px-4 py-3 font-medium">Pickup ends</th>
                          <th className="px-4 py-3"><span className="sr-only">Action</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {acceptedRows.map((row) => (
                          <tr key={row.donationId} className="border-t border-border text-foreground">
                            <td className="px-4 py-4">
                              <p className="font-semibold">{row.foodName}</p>
                              <p className="text-muted-foreground">{row.code}</p>
                            </td>
                            <td className="px-4 py-4 text-muted-foreground">{row.donorName}</td>
                            <td className="px-4 py-4 text-muted-foreground">{row.portions}</td>
                            <td className="px-4 py-4 text-muted-foreground">{row.pickupEnd}</td>
                            <td className="px-4 py-4 text-right">
                              <Button
                                type="button"
                                disabled={acceptedPending}
                                onClick={() => router.push(`/admin/assignments?donation=${encodeURIComponent(row.donationId)}`)}
                                className="min-h-11"
                              >
                                Assign
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {acceptedTotal > 0 ? (
                    <nav
                      aria-label="Accepted donation pagination"
                      className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <p className="text-sm text-muted-foreground">{acceptedSummary}</p>
                      {acceptedPageCount > 1 ? (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11 flex-1 sm:flex-none"
                            disabled={acceptedPending || acceptedPageShown <= 1}
                            onClick={() => changeListPage(acceptedPageShown - 1)}
                          >
                            Previous
                          </Button>
                          <span className="shrink-0 text-sm text-muted-foreground">
                            Page {acceptedPageShown} of {acceptedPageCount}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11 flex-1 sm:flex-none"
                            disabled={acceptedPending || acceptedPageShown >= acceptedPageCount}
                            onClick={() => changeListPage(acceptedPageShown + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      ) : null}
                    </nav>
                  ) : null}
                </>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-6">
      <button
        type="button"
        onClick={() => router.push("/admin/assignments")}
        className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Back to the list
      </button>
      <div>
        <h1 className="text-balance text-3xl font-semibold text-foreground">Assign a volunteer</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Accepted donation / {detailCode}
          {ready !== null ? <> · {ready.foodName} · {ready.portions} portions</> : null}
        </p>
      </div>

      {banner !== null ? (
        <FeedbackBanner tone={banner.tone} title={banner.title} action={banner.action}>
          {banner.message}
        </FeedbackBanner>
      ) : null}

      {detailState.status === "loading" ? (
        <div role="status" aria-busy="true" className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
          <span className="sr-only">Loading donation...</span>
          <div aria-hidden className="flex flex-col gap-6 rounded-2xl bg-card p-4 sm:p-6">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-1/3" />
          </div>
          <div aria-hidden className="flex flex-col gap-6 rounded-2xl bg-card p-4 sm:p-6">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : detailState.status === "error" ? (
        <FeedbackBanner tone="error" title="Could not load this donation" action={{ label: "Try again", onClick: reloadDetail }}>
          The donation details could not be loaded. Check your connection and try again.
        </FeedbackBanner>
      ) : ready !== null ? (
        <>
          {ready.hasPickup ? (
            <div className="rounded-xl bg-warning px-4 py-4 text-sm text-warning-foreground sm:px-5">
              Pickup ends {ready.pickupEnd}. Assign an ACTIVE volunteer before the pickup deadline.
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
            <section className="flex flex-col rounded-2xl bg-card p-4 sm:p-6">
              <h2 className="text-xl font-semibold text-foreground sm:text-2xl">{ready.foodName}</h2>
              <div className="mt-6 space-y-6 text-sm text-muted-foreground sm:text-body">
                <div><p>{ready.donorName}</p><p>{ready.portions} portions</p></div>
                <div><p className="break-words">{ready.address}</p><p>{ready.window}</p></div>
                <p>Status: {displayStatus}</p>
              </div>
              <p className="mt-8 text-sm text-muted-foreground">
                Assigning moves the donation to ASSIGNED. The volunteer is not notified yet.
              </p>
            </section>

            <section className="flex flex-col rounded-2xl bg-card p-4 sm:p-6">
              {!awaiting ? (
                <FeedbackBanner tone="neutral" title="Not waiting for a volunteer" action={{ label: "Back to the list", href: "/admin/assignments" }}>
                  This donation is not waiting for a volunteer. Its current status is {displayStatus}.
                </FeedbackBanner>
              ) : (
                <>
                  <h2 className="text-xl font-semibold text-foreground sm:text-2xl">Choose an active volunteer</h2>
                  {volunteersState.status === "loading" ? (
                    <div role="status" aria-busy="true" className="mt-6 flex flex-col gap-4">
                      <span className="sr-only">Loading volunteers...</span>
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-24 w-full" />
                      <Skeleton className="h-24 w-full" />
                    </div>
                  ) : volunteersState.status === "error" ? (
                    <div className="mt-6">
                      <FeedbackBanner tone="error" title="Could not load volunteers" action={{ label: "Try again", onClick: reloadVolunteers }}>
                        The volunteer list could not be loaded. Check your connection and try again.
                      </FeedbackBanner>
                    </div>
                  ) : volunteerTotal === 0 && volunteersQuery === "" ? (
                    <div className="mt-6">
                      <EmptyState title="No active volunteer is available yet" description="Active volunteers will appear here." />
                    </div>
                  ) : (
                    <>
                      <input
                        type="search"
                        value={search}
                        disabled={busy || assigned}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search volunteers by name"
                        aria-label="Search volunteers by name"
                        maxLength={100}
                        className="mt-6 min-h-11 w-full rounded-lg bg-muted px-4 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <div role="radiogroup" aria-label="Active volunteers" className="mt-6 flex flex-col gap-4">
                        {volunteerRows.map((volunteer) => {
                          const selected = volunteer.volunteerId === selectedId;
                          return (
                            <label
                              key={volunteer.volunteerId}
                              className={`block cursor-pointer rounded-lg border p-4 ${selected ? "border-primary bg-success" : "border-transparent bg-muted"}`}
                            >
                              <span className="flex items-center gap-3">
                                <input
                                  type="radio"
                                  name="volunteer"
                                  value={volunteer.volunteerId}
                                  checked={selected}
                                  disabled={busy || assigned || volunteersPending}
                                  onChange={() => setSelectedId(volunteer.volunteerId)}
                                  className="size-4 accent-primary"
                                />
                                <span className={`text-base font-semibold ${selected ? "text-primary" : "text-foreground"}`}>
                                  {volunteer.fullName}
                                </span>
                              </span>
                              <span className="mt-3 block text-sm text-muted-foreground">
                                {availabilityLine(volunteer.availability)}
                              </span>
                            </label>
                          );
                        })}
                        {volunteerRows.length === 0 ? (
                          <p className="text-sm text-muted-foreground">No active volunteer matches that name.</p>
                        ) : null}
                      </div>
                      {volunteerTotal > 0 ? (
                        <nav
                          aria-label="Volunteer pagination"
                          className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <p className="text-sm text-muted-foreground">{summary}</p>
                          {volunteerPages > 1 ? (
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11 flex-1 sm:flex-none"
                                disabled={volunteerPage <= 1 || busy || assigned || volunteersBusy}
                                onClick={() => changePage(volunteerPage - 1)}
                              >
                                Previous
                              </Button>
                              <span className="shrink-0 text-sm text-muted-foreground">
                                Page {volunteerPage} of {volunteerPages}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11 flex-1 sm:flex-none"
                                disabled={volunteerPage >= volunteerPages || busy || assigned || volunteersBusy}
                                onClick={() => changePage(volunteerPage + 1)}
                              >
                                Next
                              </Button>
                            </div>
                          ) : null}
                        </nav>
                      ) : null}
                    </>
                  )}
                </>
              )}
              {awaiting ? (
                <div className="mt-8 pt-4 sm:pt-8">
                  <Button
                    type="button"
                    disabled={selectedId === null || busy || assigned || volunteersPending || volunteersState.status !== "ready"}
                    onClick={() => void assign()}
                    className="min-h-11 w-full sm:w-auto sm:min-w-[210px]"
                  >
                    Assign volunteer
                  </Button>
                </div>
              ) : null}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
