"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { nextSort, type SortState } from "./sortable-table-logic";

export type SortableColumn<Row, K extends string> = {
  key: K;
  header: string;
  align?: "left" | "center";
  render: (row: Row) => ReactNode;
};

export type RowLink = { href: string; label: string };

export type SortableTableProps<Row, K extends string> = {
  caption: string;
  rows: Row[];
  columns: SortableColumn<Row, K>[];
  getRowKey: (row: Row) => string;
  /** The first column's content becomes a link that covers the whole row. */
  rowLink?: (row: Row) => RowLink | null;
  /** The sort buttons show only when onSortChange is passed. */
  sort?: SortState<K> | null;
  onSortChange?: (next: SortState<K> | null) => void;
};

const CELL = "px-3 md:px-4";

/** A table that scrolls inside its own box, so the page never slides. The header sticks to the top of the box. */
export function SortableTable<Row, K extends string>({
  caption,
  rows,
  columns,
  getRowKey,
  rowLink,
  sort,
  onSortChange,
}: SortableTableProps<Row, K>) {
  const boxRef = useRef<HTMLDivElement>(null);

  function handleSort(key: K) {
    boxRef.current?.scrollTo({ top: 0 });
    onSortChange?.(nextSort(sort ?? null, key));
  }

  return (
    <div
      ref={boxRef}
      role="region"
      aria-label={caption}
      tabIndex={0}
      className="isolate max-h-[70dvh] overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <table className="w-full min-w-[48rem] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sort?.key === column.key ? sort : null;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    onSortChange
                      ? active
                        ? active.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                      : undefined
                  }
                  className={cn(
                    "sticky top-0 z-10 whitespace-nowrap bg-primary py-3 text-left text-sm font-semibold text-primary-foreground",
                    CELL,
                    column.align === "center" && "text-center",
                  )}
                >
                  {onSortChange ? (
                    <button
                      type="button"
                      onClick={() => handleSort(column.key)}
                      className="inline-flex items-center gap-1 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
                    >
                      {column.header}
                      {active ? (
                        active.direction === "asc" ? (
                          <ArrowUp aria-hidden className="size-4" />
                        ) : (
                          <ArrowDown aria-hidden className="size-4" />
                        )
                      ) : null}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-b border-border">
          {rows.map((row) => {
            const link = rowLink?.(row) ?? null;
            return (
              <tr
                key={getRowKey(row)}
                className={cn("relative", link && "hover:bg-primary/5 focus-within:bg-primary/5")}
              >
                {columns.map((column, index) => {
                  const content = column.render(row);
                  return (
                    <td
                      key={column.key}
                      className={cn(
                        "py-3.5 align-middle tabular-nums text-foreground",
                        CELL,
                        column.align === "center" && "text-center",
                      )}
                    >
                      {index === 0 && link ? (
                        <Link
                          href={link.href}
                          className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {content}
                          <span className="sr-only">: {link.label}</span>
                        </Link>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
