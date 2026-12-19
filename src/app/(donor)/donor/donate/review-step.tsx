"use client";

import { CalendarClock, Check, ImageOff, MapPin, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { Button } from "@/components/ui/button";
import { cn } from "cn"
import { WizardProgress } from "./wizard-progress";

type ReviewStepProps = {
  foodName: string;
  summary: string;
  safetyLines: string[];
  pickupLines: string[];
  photoUrl?: string | null;
  onBack?: () => void;
  onEdit?: () => void;
  confirmed?: boolean;
  onConfirmedChange?: (confirmed: boolean) => void;
  onSubmit?: () => void;
  submitDisabled?: boolean;
  posting?: boolean;
  error?: { message: string; lines: string[] } | null;
};

type Fact = { label: string; value: string };

const SCREENING = "Visual screening";
const WINDOW = "Pickup window";
const ADDRESS = "Address";

// A line reads "Label: value". A line without ": " is a plain note; a note such as
// "Packaging clean · No opened food or leftovers" is several short confirmations.
function splitFacts(lines: string[]): { facts: Fact[]; notes: string[] } {
  const facts: Fact[] = [];
  const notes: string[] = [];
  for (const line of lines) {
    const split = line.indexOf(": ");
    if (split === -1) notes.push(...line.split(" · "));
    else facts.push({ label: line.slice(0, split), value: line.slice(split + 2) });
  }
  return { facts, notes };
}

// "19 Dec 2026 · 3:00–5:00 PM" shows the time big and the date under it; a window
// that crosses midnight has no " · " and reads as one line.
function WindowValue({ value }: { value: string }) {
  const split = value.indexOf(" · ");
  if (split === -1) {
    return <p className="text-heading font-semibold text-pretty text-(--fl-ink)">{value}</p>;
  }
  return (
    <>
      <p className="text-title font-semibold tabular-nums text-(--fl-ink)">{value.slice(split + 3)}</p>
      <p className="text-body-lg tabular-nums text-(--fl-muted)">{value.slice(0, split)}</p>
    </>
  );
}

export function ReviewStep({
  foodName,
  summary,
  safetyLines,
  pickupLines,
  photoUrl = null,
  onBack,
  onEdit,
  confirmed = false,
  onConfirmedChange,
  onSubmit,
  submitDisabled = false,
  posting = false,
  error = null,
}: ReviewStepProps) {
  const bannerRef = useRef<HTMLDivElement>(null);
  // The photo frame follows the photo: wide for a landscape shot, upright for a portrait one.
  const [portrait, setPortrait] = useState(false);

  function readOrientation(image: HTMLImageElement) {
    if (image.naturalWidth > 0) setPortrait(image.naturalHeight > image.naturalWidth);
  }

  // The failed post shows above the actions: bring the reason into view.
  useEffect(() => {
    if (error === null) return;
    const frame = window.requestAnimationFrame(() => {
      bannerRef.current?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [error]);

  const safety = splitFacts(safetyLines);
  const screening = safety.facts.find((fact) => fact.label === SCREENING);
  const safetyFacts = safety.facts.filter((fact) => fact.label !== SCREENING);
  const pickup = splitFacts(pickupLines);
  const windowFact = pickup.facts.find((fact) => fact.label === WINDOW);
  const addressFact = pickup.facts.find((fact) => fact.label === ADDRESS);
  const pickupExtras = pickup.facts.filter((fact) => fact.label !== WINDOW && fact.label !== ADDRESS);
  const chips = summary.split(" · ").filter((part) => part !== "");

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="text-title font-semibold text-balance text-(--fl-ink) sm:text-display">
          Review your donation
        </h1>
        <p className="mt-2 max-w-2xl text-body-lg text-pretty text-(--fl-muted)">
          Check every detail before it becomes available to the organization.
        </p>
      </header>

      <div className="my-2">
        <WizardProgress currentStep={4} />
      </div>

      <div className="grid max-w-5xl gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-12 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className={cn("relative w-full self-start lg:sticky lg:top-24", portrait && photoUrl !== null && "max-w-xs")}>
          {photoUrl === null ? (
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-2xl bg-(--fl-ink)/5 text-(--fl-muted)">
              <ImageOff aria-hidden="true" className="size-8" />
              <p className="text-body">Photo preview unavailable</p>
            </div>
          ) : (
            <a
              href={photoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open the food photo in a new tab"
              className="block overflow-hidden rounded-2xl shadow-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {/* The signed url expires, so a plain img reads it without a next/image loader. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoUrl}
                alt="Food photo"
                ref={(node) => {
                  if (node !== null && node.complete) readOrientation(node);
                }}
                onLoad={(event) => readOrientation(event.currentTarget)}
                className={cn("block w-full object-cover", portrait ? "aspect-[3/4]" : "aspect-[4/3]")}
              />
            </a>
          )}
          {screening === undefined ? null : (
            <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-background px-3 py-1.5 text-body font-semibold text-primary shadow-sm">
              <Check aria-hidden="true" className="size-4" />
              {screening.label}: {screening.value}
            </span>
          )}
        </div>

        <div className="flex min-w-0 max-w-2xl flex-col gap-8">
          <div className="flex flex-col gap-4">
            <h2 className="text-title font-semibold text-balance text-(--fl-ink) sm:text-display">{foodName}</h2>
            {chips.length === 0 ? null : (
              <ul className="flex flex-wrap gap-2">
                {chips.map((chip, index) => (
                  <li
                    key={`${index}-${chip}`}
                    className="rounded-full bg-(--fl-ink)/5 px-3 py-1 text-body font-medium tabular-nums text-(--fl-ink)"
                  >
                    {chip}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <section className="flex flex-col gap-5 rounded-2xl bg-success p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-heading font-semibold text-balance text-(--fl-ink)">Pickup details</h3>
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-body font-medium text-primary underline underline-offset-4"
                onClick={onEdit}
                disabled={posting}
              >
                <Pencil aria-hidden="true" className="size-4" />
                Edit details
              </Button>
            </div>
            {windowFact === undefined ? null : (
              <div className="flex items-start gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-background text-primary">
                  <CalendarClock aria-hidden="true" className="size-5" />
                </span>
                <div className="flex min-w-0 flex-col">
                  <p className="text-body text-(--fl-muted)">{windowFact.label}</p>
                  <WindowValue value={windowFact.value} />
                </div>
              </div>
            )}
            {addressFact === undefined ? null : (
              <div className="flex items-start gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-background text-primary">
                  <MapPin aria-hidden="true" className="size-5" />
                </span>
                <div className="flex min-w-0 flex-col">
                  <p className="text-body text-(--fl-muted)">{addressFact.label}</p>
                  <p className="text-body-lg font-medium text-pretty text-(--fl-ink)">{addressFact.value}</p>
                </div>
              </div>
            )}
            {pickupExtras.map((fact, index) => (
              <p key={`${index}-${fact.label}`} className="text-body-lg text-(--fl-ink)">
                <span className="text-(--fl-muted)">{fact.label}: </span>
                {fact.value}
              </p>
            ))}
            {pickup.notes.map((note, index) => (
              <p key={`${index}-${note}`} className="text-body-lg text-(--fl-ink)">
                {note}
              </p>
            ))}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-heading font-semibold text-balance text-(--fl-ink)">Food safety</h3>
            <dl className="flex flex-col divide-y divide-border">
              {safetyFacts.map((fact, index) => (
                <div
                  key={`${index}-${fact.label}`}
                  className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-6"
                >
                  <dt className="text-body text-(--fl-muted) sm:w-32 sm:shrink-0">{fact.label}</dt>
                  <dd className="text-body-lg font-medium tabular-nums text-pretty text-(--fl-ink)">{fact.value}</dd>
                </div>
              ))}
            </dl>
            {safety.notes.length === 0 ? null : (
              <ul className="flex flex-col gap-2 border-t border-border pt-4">
                {safety.notes.map((note, index) => (
                  <li key={`${index}-${note}`} className="flex items-center gap-2 text-body-lg text-(--fl-ink)">
                    <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
                    {note}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="flex flex-col gap-6">
            <label
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors",
                confirmed ? "border-primary bg-success" : "border-border",
              )}
            >
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 accent-(--fl-primary)"
                {...(onConfirmedChange === undefined
                  ? {}
                  : {
                      checked: confirmed,
                      onChange: (event) => onConfirmedChange(event.target.checked),
                    })}
              />
              <span className="flex flex-col gap-1">
                <span className="text-body-lg font-medium text-(--fl-ink)">
                  I confirm this information is true and complete.
                </span>
                <span className="text-body text-pretty text-(--fl-muted)">
                  Posting generates a secure QR label and makes your donation available to the
                  organization.
                </span>
              </span>
            </label>

            {error === null ? null : (
              <div ref={bannerRef}>
                <FeedbackBanner tone="error" title="Could not post the donation">
                  {error.message}
                  {error.lines.length === 0 ? null : (
                    <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                      {error.lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </FeedbackBanner>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <Button
                type="button"
                size="lg"
                className="w-full sm:w-[14.5rem]"
                disabled={onSubmit === undefined || submitDisabled}
                onClick={onSubmit}
              >
                {posting ? "Posting…" : "Submit donation"}
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                className="w-full sm:w-[14.5rem]"
                onClick={onBack}
                disabled={posting}
              >
                Back
              </Button>
            </div>
            {submitDisabled && !posting ? (
              <p className="-mt-3 text-body text-pretty text-(--fl-muted)">
                Posting is enabled only after all required fields and the confirmation are complete.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
