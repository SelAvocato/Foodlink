"use client";

import { CalendarClock } from "lucide-react";
import type { ChangeEvent, ComponentProps, KeyboardEvent, MouseEvent } from "react";

import { cn } from "@/lib/utils";

// Formatted in UTC so the text always shows the entered hour and minute, even for a
// wall-clock time that does not exist in the viewer's zone (a daylight-saving gap).
const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});
const TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

/** Turns a datetime-local value ("2005-10-20T10:00") into "October 20, 2005 10:00 AM". */
function readableDateTime(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
    ),
  );
  if (Number.isNaN(date.getTime())) return null;
  return `${DATE_FORMAT.format(date)} ${TIME_FORMAT.format(date)}`;
}

function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // The browser refused (no user gesture); the native behavior stays as the fallback.
  }
}

type DateTimeFieldProps = Omit<ComponentProps<"input">, "type" | "size" | "value" | "onChange"> & {
  /** A datetime-local value, or an empty string. */
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

/**
 * A date and time field that shows a readable date once chosen. The native
 * datetime-local input stays as a transparent layer over the whole field and becomes visible while focused, so the time can be seen and typed; one
 * real control keeps the label, the id and the aria attributes, and a click
 * anywhere on the field opens the picker.
 */
export function DateTimeField({ value, onChange, className, ...rest }: DateTimeFieldProps) {
  const text = readableDateTime(value);
  const invalid = rest["aria-invalid"] === true || rest["aria-invalid"] === "true";

  return (
    <div
      className={cn(
        "group relative flex h-11 w-full items-center gap-3 rounded-sm border border-input bg-transparent px-4 text-base transition-colors focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/25 has-[:disabled]:opacity-50 md:text-sm",
        invalid && "border-danger ring-3 ring-danger/20",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("min-w-0 flex-1 truncate group-focus-within:hidden", text ? "text-(--fl-ink)" : "text-muted-foreground")}
      >
        {text ?? "Choose date and time"}
      </span>
      <CalendarClock
        aria-hidden="true"
        className="size-5 shrink-0 text-(--fl-muted) group-focus-within:hidden"
      />
      <input
        {...rest}
        type="datetime-local"
        value={value}
        onChange={onChange}
        onClick={(event: MouseEvent<HTMLInputElement>) => openPicker(event.currentTarget)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openPicker(event.currentTarget);
          }
        }}
        className="absolute inset-0 size-full cursor-pointer border-0 bg-transparent px-4 text-base text-(--fl-ink) opacity-0 outline-none focus:opacity-100 disabled:cursor-not-allowed md:text-sm"
      />
    </div>
  );
}
