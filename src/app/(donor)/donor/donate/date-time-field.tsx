"use client";

import { CalendarClock, Clock } from "lucide-react";
import {
  useId,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

import { cn } from "@/lib/utils";

// Formatted in UTC so the text always shows the entered day and time, whatever the viewer's zone.
const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

type Parts = { date: string; time: string };
type Part = keyof Parts;

/** Splits a datetime-local value ("2005-10-20T10:00") into its date and time inputs' values. */
function splitValue(value: string): Parts {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value);
  return match ? { date: match[1], time: match[2] } : { date: "", time: "" };
}

/** Turns "2005-10-20" into "Oct 20, 2005", or null when it is not a real date. */
function readableDate(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(parsed.getTime()) ? null : DATE_FORMAT.format(parsed);
}

/** Turns "14:05" into "2:05 PM", or null when it is not a real time. */
function readableTime(time: string): string | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const parsed = new Date(Date.UTC(1970, 0, 1, Number(match[1]), Number(match[2])));
  return Number.isNaN(parsed.getTime()) ? null : TIME_FORMAT.format(parsed);
}

/** Opens the browser picker. Returns false only when the call throws; a silent no-op still returns true. */
function openPicker(input: HTMLInputElement): boolean {
  try {
    input.showPicker();
    return true;
  } catch {
    return false;
  }
}

const PICKER_BASE =
  "absolute inset-0 size-full cursor-pointer border-0 outline-none disabled:cursor-not-allowed";

/** Invisible over the readable text, or a visible native editor when the browser has no picker. */
function pickerClass(editorShown: boolean) {
  return cn(
    PICKER_BASE,
    editorShown
      ? "bg-background px-3 text-base text-(--fl-ink) md:text-sm"
      : "bg-transparent opacity-0",
  );
}

type DateTimeFieldProps = Omit<ComponentProps<"input">, "type" | "size" | "value" | "onChange"> & {
  /** A datetime-local value ("YYYY-MM-DDTHH:mm"), or an empty string. */
  value: string;
  /** Called with the full value once both parts are filled, or with "" while one is missing. */
  onValueChange: (value: string) => void;
};

/**
 * A date and a time as two native inputs in one box, so the browser's calendar closes as soon as
 * a day is chosen. Each part shows readable text and opens the browser's own picker on a click. If
 * the picker call throws, that part's native editor is shown instead; a browser whose showPicker()
 * silently does nothing gets no editor (known limit, see PROJECT_NOTES).
 * The label, id and aria attributes sit on the date input; the time input is named after the same
 * label. A date without a time (or the reverse) stays on screen but reports "" to the form, which
 * then asks for the missing part.
 */
export function DateTimeField({
  value,
  onValueChange,
  className,
  disabled,
  ...rest
}: DateTimeFieldProps) {
  const [draft, setDraft] = useState<Parts>({ date: "", time: "" });
  const [editorShown, setEditorShown] = useState<Record<Part, boolean>>({
    date: false,
    time: false,
  });
  const timeId = useId();
  const dateId = rest.id;
  const draftComplete = draft.date !== "" && draft.time !== "";
  // A value from the form wins. With no value, a complete draft means the form cleared it.
  const shown: Parts =
    value !== "" ? splitValue(value) : draftComplete ? { date: "", time: "" } : draft;
  const invalid = rest["aria-invalid"] === true || rest["aria-invalid"] === "true";
  const text = readableDate(shown.date);
  const timeText = readableTime(shown.time);

  function update(next: Parts) {
    setDraft(next);
    const combined = next.date !== "" && next.time !== "" ? `${next.date}T${next.time}` : "";
    if (combined !== value) onValueChange(combined);
  }

  function open(part: Part, input: HTMLInputElement) {
    if (!openPicker(input)) setEditorShown((current) => ({ ...current, [part]: true }));
  }

  function handlers(part: Part) {
    return {
      onClick: (event: MouseEvent<HTMLInputElement>) => open(part, event.currentTarget),
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
        if (editorShown[part]) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open(part, event.currentTarget);
        }
      },
    };
  }

  return (
    <div
      className={cn(
        "flex h-11 w-full items-center rounded-sm border border-input bg-transparent text-base transition-colors md:text-sm",
        "focus-within:border-primary focus-within:ring-3 focus-within:ring-ring/50",
        "has-disabled:cursor-not-allowed has-disabled:opacity-50",
        invalid && "border-danger ring-3 ring-danger/20",
        className,
      )}
    >
      <div className="relative flex h-full min-w-0 flex-1 items-center gap-2 px-3">
        <span
          aria-hidden="true"
          className={cn("min-w-0 flex-1 truncate", text ? "text-(--fl-ink)" : "text-muted-foreground")}
        >
          {text ?? "Choose date"}
        </span>
        <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-(--fl-muted)" />
        <input
          {...rest}
          type="date"
          value={shown.date}
          disabled={disabled}
          onChange={(event) => update({ date: event.target.value, time: shown.time })}
          {...handlers("date")}
          className={pickerClass(editorShown.date)}
        />
      </div>
      <span aria-hidden="true" className="h-5 w-px shrink-0 bg-input" />
      <div className="relative flex h-full w-[8.5rem] shrink-0 items-center gap-2 px-3">
        <span
          aria-hidden="true"
          className={cn(
            "min-w-0 flex-1 truncate",
            timeText ? "text-(--fl-ink)" : "text-muted-foreground",
          )}
        >
          {timeText ?? "Time"}
        </span>
        <Clock aria-hidden="true" className="size-5 shrink-0 text-(--fl-muted)" />
        <input
          id={timeId}
          type="time"
          aria-label={dateId ? "time" : "Time"}
          aria-labelledby={dateId ? `${dateId} ${timeId}` : undefined}
          aria-describedby={rest["aria-describedby"]}
          aria-invalid={invalid ? true : undefined}
          value={shown.time}
          disabled={disabled}
          onChange={(event) => update({ date: shown.date, time: event.target.value })}
          {...handlers("time")}
          className={pickerClass(editorShown.time)}
        />
      </div>
    </div>
  );
}
