"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CircleCheck,
  CircleX,
  Clock,
  FilePen,
  Handshake,
  Package,
  PackageCheck,
  Send,
  Truck,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  REQUEST_TIMEOUT_MS,
  buildListQuery,
  emptyState,
  mapRow,
  parseListResponse,
  type DonationListItemJson,
  type DonationListResponseJson,
} from "../donations/donations-logic";
import {
  JOURNEY_LABELS,
  greetingFor,
  journeyStep,
  nextStepLine,
  parseImpactTotals,
  pickupStrip,
  profileFirstName,
  rowCountdown,
  type ImpactTotals,
} from "./overview-logic";

const PAGE_SIZE = 5;
const LIST_QUERY = buildListQuery({
  tab: "active",
  search: "",
  status: "",
  page: 1,
  pageSize: PAGE_SIZE,
});
const EMPTY_ACTIVE = emptyState("active", false);
/** The clock is re-read this often so countdowns, the strip and the greeting stay true. */
const TICK_MS = 60_000;

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const TEXT_LINK = `inline-flex min-h-11 items-center text-body font-medium text-primary underline-offset-4 hover:underline ${FOCUS}`;
const TRY_AGAIN = `inline-flex h-12 shrink-0 items-center justify-center rounded-xl border border-danger px-5 text-body font-semibold hover:bg-danger/5 ${FOCUS}`;

type Loaded = {
  /** null when the list request failed (network, timeout, status or wrong shape). */
  list: DonationListResponseJson | null;
  name: string | null;
  /** Read when the load finishes and again on every tick, never during render. */
  now: Date;
  hour: number;
};

/** The list answer, or null on any failure. */
async function loadList(): Promise<DonationListResponseJson | null> {
  try {
    // The signal also covers the body read below.
    const response = await fetch(`/api/donor/donations?${LIST_QUERY}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return parseListResponse((await response.json()) as unknown);
  } catch {
    return null;
  }
}

/** The donor's first name, or null on any failure: the greeting never fails the page. */
async function loadProfileName(): Promise<string | null> {
  try {
    const response = await fetch("/api/donor/profile", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return profileFirstName((await response.json()) as unknown);
  } catch {
    return null;
  }
}

/** The portions and people totals, or null on any failure: the impact slots never fail the page. */
async function loadImpact(): Promise<ImpactTotals | null> {
  try {
    const response = await fetch("/api/donor/achievements", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return parseImpactTotals((await response.json()) as unknown);
  } catch {
    return null;
  }
}

function Bar({ className }: { className: string }) {
  return <div aria-hidden className={`rounded-md bg-border motion-safe:animate-pulse ${className}`} />;
}

/** One impact number: the real value, or a dash that says why there is no number. */
function ImpactNumber({ value, loading }: { value: number | null; loading: boolean }) {
  if (value !== null) return <>{value.toLocaleString("en-US")}</>;
  return (
    <>
      <span aria-hidden>–</span>
      <span className="sr-only">{loading ? "Loading" : "Not available right now"}</span>
    </>
  );
}

type Look = {
  Icon: LucideIcon;
  /** Filled circle: finished and current steps. */
  solid: string;
  /** Soft halo around the current step. */
  halo: string;
  /** Line that leads into this step once it is reached. */
  line: string;
  /** Soft pill and icon bubble. */
  soft: string;
  /** Text colour for the countdown. */
  text: string;
  /** Tint behind the pickup window. */
  panel: string;
};

const NEUTRAL_LOOK: Look = {
  Icon: Package,
  solid: "bg-muted text-foreground",
  halo: "ring-border",
  line: "before:bg-border",
  soft: "bg-muted text-foreground",
  text: "text-foreground",
  panel: "bg-muted/60",
};

/** One look per journey step, in the order of JOURNEY_LABELS, so a colour always means a stage. */
const STEP_LOOK: readonly Look[] = [
  {
    Icon: Send,
    solid: "bg-sky-600 text-primary-foreground",
    halo: "ring-sky-200",
    line: "before:bg-sky-600",
    soft: "bg-sky-100 text-sky-800",
    text: "text-sky-700",
    panel: "bg-sky-50",
  },
  {
    Icon: Handshake,
    solid: "bg-violet-600 text-primary-foreground",
    halo: "ring-violet-200",
    line: "before:bg-violet-600",
    soft: "bg-violet-100 text-violet-800",
    text: "text-violet-700",
    panel: "bg-violet-50",
  },
  {
    Icon: UserCheck,
    solid: "bg-amber-600 text-primary-foreground",
    halo: "ring-amber-200",
    line: "before:bg-amber-600",
    soft: "bg-amber-100 text-amber-900",
    text: "text-amber-800",
    panel: "bg-amber-50",
  },
  {
    Icon: Truck,
    solid: "bg-teal-600 text-primary-foreground",
    halo: "ring-teal-200",
    line: "before:bg-teal-600",
    soft: "bg-teal-100 text-teal-800",
    text: "text-teal-700",
    panel: "bg-teal-50",
  },
  {
    Icon: PackageCheck,
    solid: "bg-primary text-primary-foreground",
    halo: "ring-primary/25",
    line: "before:bg-primary",
    soft: "bg-success text-success-foreground",
    text: "text-primary",
    panel: "bg-success",
  },
];

function lookFor(step: number | null): Look {
  return step === null ? NEUTRAL_LOOK : (STEP_LOOK[step] ?? NEUTRAL_LOOK);
}

/** Icon and circle colour for each count card. */
const COUNT_LOOK: Partial<Record<string, { Icon: LucideIcon; tone: string }>> = {
  "Active donations": { Icon: Truck, tone: "bg-success text-primary" },
  "Saved draft": { Icon: FilePen, tone: "bg-muted text-muted-foreground" },
  Completed: { Icon: CircleCheck, tone: "bg-primary text-primary-foreground" },
  "Not completed": { Icon: CircleX, tone: "bg-warning text-warning-foreground" },
};

/** A soft tinted pill for the status word, in the colour of its step. */
function StatusPill({ label, look }: { label: string; look: Look }) {
  return (
    <span
      className={`inline-flex w-fit shrink-0 items-center rounded-full px-3 py-1 text-body font-semibold ${look.soft}`}
    >
      {label}
    </span>
  );
}

/** Five steps joined by a line: each has its own icon and colour; finished steps are filled, the current one has a halo. */
function JourneyStepper({ step }: { step: number }) {
  return (
    <>
      <p className="sr-only">
        Step {step + 1} of {JOURNEY_LABELS.length}: {JOURNEY_LABELS[step]}
      </p>
      <ol aria-hidden className="isolate mt-6 grid grid-cols-5">
        {JOURNEY_LABELS.map((label, index) => {
          const look = lookFor(index);
          const reached = index <= step;
          const current = index === step;
          const line =
            index === 0
              ? ""
              : `before:absolute before:top-4.5 before:right-1/2 before:-mt-px before:h-0.5 before:w-full ${
                  reached ? look.line : "before:bg-border"
                }`;
          return (
            <li key={label} className={`relative flex flex-col items-center gap-2 text-center ${line}`}>
              <span
                className={`relative z-10 flex size-9 items-center justify-center rounded-full ${
                  current
                    ? `${look.solid} ring-4 ${look.halo}`
                    : reached
                      ? look.solid
                      : "bg-card text-muted-foreground ring-2 ring-border"
                }`}
              >
                <look.Icon aria-hidden className="size-5" />
              </span>
              <span
                className={`hidden text-body md:block ${
                  current ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
      <p aria-hidden className="mt-3 text-body font-semibold text-foreground md:hidden">
        Step {step + 1} of {JOURNEY_LABELS.length}: {JOURNEY_LABELS[step]}
      </p>
    </>
  );
}

export function OverviewView() {
  const [state, setState] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);
  // The impact totals load on their own and are tagged with the retry they belong to,
  // so a slow or failed answer never delays the page and a retry shows loading again.
  const [impactResult, setImpactResult] = useState<{ key: number; totals: ImpactTotals | null } | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([loadList(), loadProfileName()]).then(([list, name]) => {
      if (!active) return;
      // The browser clock is read here, never during render.
      const finishedAt = new Date();
      setState({ list, name, now: finishedAt, hour: finishedAt.getHours() });
    });
    return () => {
      active = false;
    };
  }, [retry]);

  useEffect(() => {
    let active = true;
    void loadImpact().then((totals) => {
      if (active) setImpactResult({ key: retry, totals });
    });
    return () => {
      active = false;
    };
  }, [retry]);

  useEffect(() => {
    const timer = setInterval(() => {
      const tickedAt = new Date();
      setState((previous) =>
        previous === null ? previous : { ...previous, now: tickedAt, hour: tickedAt.getHours() },
      );
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const loading = state === null;
  const list = state?.list ?? null;
  const failed = !loading && list === null;
  const ready = !loading && !failed;
  const impactLoading = impactResult === null || impactResult.key !== retry;
  const impact = impactLoading ? null : impactResult.totals;
  const impactFailed = !impactLoading && impact === null;
  const now = state === null ? null : state.now;
  const items: DonationListItemJson[] = list?.items ?? [];
  const rows = items.map((item) => ({ item, row: mapRow(item) }));
  const strip = state === null || failed ? null : pickupStrip(items, state.now);

  const title =
    state === null
      ? "Welcome"
      : state.name === null
        ? greetingFor(state.hour)
        : `${greetingFor(state.hour)}, ${state.name}`;

  const countItems: [string, number][] =
    list === null
      ? []
      : [
          ["Active donations", list.counts.active],
          ["Saved draft", list.counts.drafts],
          ["Completed", list.counts.completed],
          ["Not completed", list.counts.notCompleted],
        ];

  const activeCount = list === null ? 0 : list.counts.active;
  const subtitle = !ready
    ? null
    : activeCount === 0
      ? "Nothing is in progress right now."
      : `${activeCount} ${activeCount === 1 ? "donation is" : "donations are"} in progress.`;

  return (
    <div className="max-w-5xl space-y-8">
      <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-display text-title text-balance text-foreground md:text-display">{title}</h1>
          {subtitle !== null ? <p className="text-body-lg text-pretty text-muted-foreground">{subtitle}</p> : null}
        </div>
        <Button asChild size="lg" className="w-full px-8 font-semibold sm:w-auto">
          <Link href="/donor/donate">Donate food</Link>
        </Button>
      </header>

      {strip !== null ? (
        <p
          role="status"
          className="flex items-start gap-3 rounded-2xl bg-warning px-5 py-4 text-body-lg font-medium text-warning-foreground shadow-sm ring-1 ring-warning-foreground/10"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background/70">
            <Clock aria-hidden className="size-5" />
          </span>
          <span className="pt-1 text-pretty">{strip}</span>
        </p>
      ) : null}

      {loading ? <Bar className="h-28 rounded-2xl" /> : null}
      {ready ? (
        <section aria-label="Donation counts">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border shadow-sm ring-1 ring-border md:grid-cols-4">
            {countItems.map(([label, value]) => {
              const look = COUNT_LOOK[label] ?? { Icon: Package, tone: "bg-muted text-muted-foreground" };
              return (
                <div key={label} className="flex flex-col-reverse gap-2 bg-card px-5 py-5 md:px-6">
                  <dt className="text-body font-medium text-muted-foreground">{label}</dt>
                  <dd className="flex items-center gap-3 font-display text-display font-semibold tabular-nums lining-nums text-foreground">
                    <span
                      aria-hidden
                      className={`flex size-10 shrink-0 items-center justify-center rounded-full ${look.tone}`}
                    >
                      <look.Icon className="size-5" />
                    </span>
                    {value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ) : null}

      {failed ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-danger bg-card px-5 py-4 text-danger shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="text-body-lg font-semibold">Could not load your donations</p>
            <p className="text-body">Check your connection and try again.</p>
          </div>
          <button
            type="button"
            className={TRY_AGAIN}
            onClick={() => {
              setState(null);
              setRetry((value) => value + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <section aria-labelledby="active-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="active-heading" className="text-heading font-semibold text-foreground">
              Active donations
            </h2>
            <Link href="/donor/donations" className={TEXT_LINK}>
              View all
            </Link>
          </div>

          {loading ? (
            <div className="space-y-4">
              <p role="status" className="sr-only">
                Loading your donations
              </p>
              <Bar className="h-52 rounded-2xl" />
              <Bar className="h-52 rounded-2xl" />
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-5 rounded-2xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-border">
              <span className="flex size-14 items-center justify-center rounded-full bg-success text-primary">
                <Package aria-hidden className="size-7" />
              </span>
              <div className="max-w-sm">
                <p className="text-heading font-semibold text-foreground">{EMPTY_ACTIVE.title}</p>
                <p className="mt-1 text-body text-pretty text-muted-foreground">{EMPTY_ACTIVE.description}</p>
              </div>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-primary px-6 font-semibold text-primary hover:bg-success"
              >
                <Link href="/donor/donate">Donate food</Link>
              </Button>
            </div>
          ) : (
            <ul className="space-y-4">
              {rows.map(({ item, row }) => {
                const step = journeyStep(item.status);
                const countdown = now === null ? null : rowCountdown(item, now);
                const next = nextStepLine(item.status);
                const look = lookFor(step);
                return (
                  <li key={row.id} className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border md:p-6">
                    <div className="flex flex-col-reverse gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 items-start gap-4">
                        <span
                          aria-hidden
                          className={`flex size-12 shrink-0 items-center justify-center rounded-full ${look.soft}`}
                        >
                          <look.Icon className="size-6" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-heading font-semibold text-balance text-foreground">{row.name}</h3>
                          <p className="mt-0.5 text-body text-muted-foreground tabular-nums">
                            {row.code}, {row.portions} {row.portions === 1 ? "portion" : "portions"}
                          </p>
                        </div>
                      </div>
                      <StatusPill label={row.status} look={look} />
                    </div>

                    <div
                      className={`mt-4 flex flex-col gap-3 rounded-xl px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6 ${look.panel}`}
                    >
                      <p>
                        <span className="block text-body text-muted-foreground">Pickup window</span>
                        <span className="text-body-lg font-semibold text-foreground">{row.pickup}</span>
                      </p>
                      {countdown !== null ? (
                        <p className={`flex items-center gap-2 text-body-lg font-semibold ${look.text}`}>
                          <Clock aria-hidden className="size-5 shrink-0" />
                          {countdown}
                        </p>
                      ) : null}
                    </div>

                    {step !== null ? <JourneyStepper step={step} /> : null}

                    <div className="mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                      <p className="text-body text-muted-foreground">{next}</p>
                      {row.action ? (
                        <Button asChild variant="outline" className="h-11 w-full px-5 font-semibold sm:w-auto">
                          <Link href={row.action.href}>View tracking</Link>
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {ready && list !== null ? (
        <section
          aria-labelledby="impact-heading"
          className="rounded-2xl bg-primary p-6 text-primary-foreground shadow-sm md:p-8"
        >
          <h2 id="impact-heading" className="text-heading font-semibold">
            Your impact
          </h2>
          <dl className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-primary-foreground/25">
            <div className="flex flex-col-reverse gap-1 sm:px-6 sm:first:pl-0 sm:last:pr-0">
              <dt className="text-body text-primary-foreground/85">Donations completed</dt>
              <dd className="font-display text-display font-semibold tabular-nums lining-nums">
                {list.counts.completed}
              </dd>
            </div>
            <div className="flex flex-col-reverse gap-1 sm:px-6 sm:first:pl-0 sm:last:pr-0">
              <dt className="text-body text-primary-foreground/85">Portions donated</dt>
              <dd className="font-display text-display font-semibold tabular-nums lining-nums">
                <ImpactNumber value={impact === null ? null : impact.portionsDonated} loading={impactLoading} />
              </dd>
            </div>
            <div className="flex flex-col-reverse gap-1 sm:px-6 sm:first:pl-0 sm:last:pr-0">
              <dt className="text-body text-primary-foreground/85">People served</dt>
              <dd className="font-display text-display font-semibold tabular-nums lining-nums">
                <ImpactNumber value={impact === null ? null : impact.peopleServed} loading={impactLoading} />
              </dd>
            </div>
          </dl>
          {impactFailed ? (
            <p className="mt-6 max-w-xl text-body">
              Portions donated and people served could not be loaded. Reload the page to try again.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
