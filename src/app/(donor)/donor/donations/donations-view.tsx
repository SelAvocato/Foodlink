import { useId, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import type { TabItem } from "@/components/shared/tab-bar";
import { SortableTable, type SortableColumn } from "@/components/shared/sortable-table";
import type { SortState } from "@/components/shared/sortable-table-logic";
import { StatusBadge } from "@/components/ui/status-badge";
import { DonationStatus } from "@/contracts/enums";

/** One table row, already formatted for display. */
export type DonationRowView = {
  id: string;
  /** "#9FC03951" */
  code: string;
  name: string;
  category: string;
  portions: number;
  /** Status label, e.g. "Assigned". */
  status: string;
  /** The raw status for the pill shade; null for a status this screen does not know. */
  statusCode: DonationStatus | null;
  /** The whole pickup window as one text, or a dash. The donor overview reads it; the table does not. */
  pickup: string;
  /** Pickup start and end as text, or a dash. */
  pickupStart: string;
  pickupEnd: string;
  /** The row's link: Resume draft for drafts, Track donation for every other row. */
  action: { label: string; href: string } | null;
};

/** A summary card under the table (Figma p12). */
export type HighlightCardView = {
  label: string;
  tone: "default" | "error";
  title: string;
  text: string;
  actions: { label: string; href?: string; arrow?: boolean }[];
};

export type DonationSortKey =
  | "code"
  | "name"
  | "portions"
  | "pickupStart"
  | "pickupEnd"
  | "status";

export type DonationsViewProps = {
  tabs: TabItem[];
  tab: string;
  onTabChange: (id: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  statusOptions: { value: string; label: string }[];
  status: string;
  onStatusChange: (value: string) => void;
  rows: DonationRowView[];
  empty: { title: string; description: string };
  summary: string;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  /** Replaces the table and pager (loading skeleton or error banner). */
  body?: ReactNode;
  /** Summary cards under the table (Figma p12). */
  highlights?: HighlightCardView[];
  /** The sort buttons show only when onSortChange is passed. */
  sort?: SortState<DonationSortKey> | null;
  onSortChange?: (next: SortState<DonationSortKey> | null) => void;
};

const SKELETON_BAR = "animate-pulse rounded-sm bg-border motion-reduce:animate-none";

/** A summary card is not shown on the tab it describes (matched by the card label). */
const HIDDEN_ON_TAB: Record<string, string> = {
  drafts: "Drafts",
  not_completed: "Not completed",
};

export type DonationsSkeletonProps = { rows?: number; label?: string };

/** Loading placeholder shaped like the donations table. Announces itself to assistive tech once. */
export function DonationsSkeleton({
  rows = 4,
  label = "Loading donations",
}: DonationsSkeletonProps) {
  const keys = Array.from({ length: rows }, (_value, index) => index);
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}...</span>
      <div aria-hidden className="overflow-hidden">
        <div className="min-w-[48rem]">
          <div className="h-11 bg-primary/20" />
          {keys.map((key) => (
            <div
              key={key}
              className="flex items-center gap-4 border-b border-border px-3 py-4 md:px-4"
            >
              <div className={cn("h-4 w-20 shrink-0", SKELETON_BAR)} />
              <div className={cn("h-4 flex-1", SKELETON_BAR)} />
              <div className={cn("h-4 w-10 shrink-0", SKELETON_BAR)} />
              <div className={cn("h-4 w-36 shrink-0", SKELETON_BAR)} />
              <div className={cn("h-4 w-36 shrink-0", SKELETON_BAR)} />
              <div className={cn("h-6 w-20 shrink-0", SKELETON_BAR)} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const PILL_SOFT = "h-7 text-primary";
const PILL_OUTLINE = "h-7 border border-border bg-transparent text-muted-foreground";

/** Stage shades of the one green; the status text always names the stage. */
const STATUS_PILL: Record<DonationStatus, string> = {
  [DonationStatus.DRAFT]: cn(PILL_SOFT, "bg-primary/10"),
  [DonationStatus.SCREENED]: cn(PILL_SOFT, "bg-primary/10"),
  [DonationStatus.POSTED]: cn(PILL_SOFT, "bg-primary/20"),
  [DonationStatus.ACCEPTED]: cn(PILL_SOFT, "bg-primary/20"),
  [DonationStatus.ASSIGNED]: "h-7 bg-primary/40 text-foreground",
  [DonationStatus.PICKED_UP]: "h-7 bg-primary/40 text-foreground",
  [DonationStatus.DELIVERED]: "h-7 bg-primary text-primary-foreground",
  [DonationStatus.CLOSED]: "h-7 bg-primary text-primary-foreground",
  [DonationStatus.REJECTED]: "h-7 bg-error text-error-foreground",
  [DonationStatus.DECLINED]: "h-7 bg-error text-error-foreground",
  [DonationStatus.REJECTED_AT_PICKUP]: "h-7 bg-error text-error-foreground",
  [DonationStatus.CANCELLED]: PILL_OUTLINE,
  [DonationStatus.EXPIRED]: PILL_OUTLINE,
};

const COLUMNS: SortableColumn<DonationRowView, DonationSortKey>[] = [
  {
    key: "code",
    header: "Code",
    render: (row) => <span className="whitespace-nowrap font-medium">{row.code}</span>,
  },
  {
    key: "name",
    header: "Donation",
    render: (row) => (
      <>
        <span className="block text-pretty font-medium">{row.name}</span>
        <span className="block text-muted-foreground">{row.category}</span>
      </>
    ),
  },
  { key: "portions", header: "Portions", align: "center", render: (row) => row.portions },
  { key: "pickupStart", header: "Pickup start", render: (row) => <span className="whitespace-nowrap">{row.pickupStart}</span> },
  { key: "pickupEnd", header: "Pickup end", render: (row) => <span className="whitespace-nowrap">{row.pickupEnd}</span> },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <StatusBadge className={row.statusCode ? STATUS_PILL[row.statusCode] : PILL_OUTLINE}>
        {row.status}
      </StatusBadge>
    ),
  },
];

/** Underline tabs: same roles and arrow keys as the shared TabBar. */
function DonationTabs({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: TabItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const base = useId();
  function onKeyDown(e: KeyboardEvent, index: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    document.getElementById(`${base}-${tabs[next].id}`)?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-border"
    >
      {tabs.map((t, i) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            id={`${base}-${t.id}`}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 border-b-[3px] text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {typeof t.count === "number" ? (
              <span
                className={cn(
                  "text-xs tabular-nums",
                  active
                    ? "rounded-full bg-primary px-2 py-0.5 font-semibold text-primary-foreground"
                    : "font-medium text-muted-foreground",
                )}
              >
                {t.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="relative md:flex-1">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pl-11"
      />
    </div>
  );
}

function StatusField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 md:shrink-0">
      <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      <div className="min-w-0 flex-1 md:w-56 md:flex-none">
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

type PageSlot = number | "ellipsis-start" | "ellipsis-end";

/** Page numbers to show: all of them up to 7 pages, else first, last and a window around the current one. */
function pageWindow(page: number, count: number): PageSlot[] {
  if (count <= 7) return Array.from({ length: count }, (_value, index) => index + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, "ellipsis-end", count];
  if (page >= count - 3) return [1, "ellipsis-start", count - 4, count - 3, count - 2, count - 1, count];
  return [1, "ellipsis-start", page - 1, page, page + 1, "ellipsis-end", count];
}

const PAGER_BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-transparent";

const PAGER_OUTLINE =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-primary px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-transparent";

function DonationsPager({
  summary,
  page,
  pageCount,
  onPageChange,
}: {
  summary: string;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}) {
  if (pageCount <= 1) {
    return (
      <p className="border-t border-border pt-3 text-sm tabular-nums text-muted-foreground">
        {summary}
      </p>
    );
  }
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm tabular-nums text-muted-foreground">{summary}</p>
      <div className="hidden items-center gap-1 sm:flex">
        <button
          type="button"
          className={PAGER_BUTTON}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        {pageWindow(page, pageCount).map((slot) =>
          typeof slot === "number" ? (
            <button
              key={slot}
              type="button"
              className={cn(
                PAGER_BUTTON,
                "size-11 px-0",
                slot === page &&
                  "bg-primary font-semibold text-primary-foreground hover:bg-primary",
              )}
              aria-current={slot === page ? "page" : undefined}
              aria-label={`Page ${slot}`}
              onClick={() => onPageChange(slot)}
            >
              {slot}
            </button>
          ) : (
            <span
              key={slot}
              aria-hidden
              className="min-w-8 text-center text-sm text-muted-foreground"
            >
              &hellip;
            </span>
          ),
        )}
        <button
          type="button"
          className={PAGER_BUTTON}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
      <div className="flex items-center justify-between gap-3 sm:hidden">
        <button
          type="button"
          className={PAGER_OUTLINE}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="text-sm font-medium tabular-nums text-foreground">
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          className={PAGER_OUTLINE}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

export function DonationsView(props: DonationsViewProps) {
  const { rows } = props;
  const rowHint =
    props.tab === "drafts"
      ? "Click any row to continue that draft."
      : "Click any row to track that donation.";
  const highlights = (props.highlights ?? []).filter(
    (card) => card.label !== HIDDEN_ON_TAB[props.tab],
  );
  return (
    <main className="text-foreground">
      <section className="-mx-[22px] -mt-[22px] bg-primary text-primary-foreground md:-mx-6 md:-mt-6">
        <div className="mx-auto flex w-full max-w-[75rem] flex-col gap-4 px-[22px] py-8 md:flex-row md:items-center md:justify-between md:px-6">
          <div className="min-w-0">
            <h1 className="text-balance text-display font-semibold">My donations</h1>
            <p className="mt-1 text-pretty text-body text-primary-foreground/90">
              Follow every donation, from draft to documented distribution.
            </p>
            <p className="mt-2 text-pretty text-sm text-primary-foreground/85">
              {rowHint}
            </p>
          </div>
          <Button
            asChild
            className="w-full shrink-0 bg-card text-primary hover:bg-card/90 focus-visible:ring-primary-foreground sm:w-auto sm:min-w-[210px]"
          >
            <Link href="/donor/donate">Donate food</Link>
          </Button>
        </div>
      </section>
      <div className="mx-auto flex max-w-6xl flex-col gap-5 pt-5">
        <DonationTabs
          tabs={props.tabs}
          value={props.tab}
          onChange={props.onTabChange}
          label="Donation tabs"
        />
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-10">
          <SearchField
            label="Search donations"
            placeholder="Search food name or donation ID"
            value={props.search}
            onChange={props.onSearchChange}
          />
          <StatusField
            label="Status"
            value={props.status}
            onChange={props.onStatusChange}
            options={props.statusOptions}
          />
        </div>
        {props.body !== undefined ? (
          props.body
        ) : rows.length === 0 ? (
          <EmptyState
            title={props.empty.title}
            description={props.empty.description}
            className="border border-border"
          />
        ) : (
          <>
            <SortableTable
              caption="Your donations"
              rows={rows}
              columns={COLUMNS}
              getRowKey={(row) => row.id}
              rowLink={(row) => row.action}
              sort={props.sort}
              onSortChange={props.onSortChange}
            />
            <DonationsPager
              summary={props.summary}
              page={props.page}
              pageCount={props.pageCount}
              onPageChange={props.onPageChange}
            />
          </>
        )}
        {highlights.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {highlights.map((card) => (
              <section
                key={card.label}
                aria-label={card.label}
                className="flex flex-col gap-2 rounded-xl border border-border bg-card p-5"
              >
                <h2
                  className={cn(
                    "text-balance text-lg font-semibold",
                    card.tone === "error" ? "text-danger" : "text-foreground",
                  )}
                >
                  {card.title}
                </h2>
                <p className="text-pretty text-sm text-muted-foreground">{card.text}</p>
                <div className="mt-1 flex flex-wrap gap-x-10">
                  {card.actions.map((action) => {
                    const cls =
                      "inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
                    const content = (
                      <>
                        {action.label}
                        {action.arrow ? <ArrowRight aria-hidden className="size-4" /> : null}
                      </>
                    );
                    return action.href ? (
                      <Link key={action.label} href={action.href} className={cls}>
                        {content}
                      </Link>
                    ) : (
                      <button key={action.label} type="button" className={cls}>
                        {content}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : null}
      </div>
    </main>
  );
}
