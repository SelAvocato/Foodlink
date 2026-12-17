"use client";

import { Check, Pencil } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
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

const checkboxClass = "size-4 shrink-0 accent-(--fl-primary)";
const linkClass =
  "h-auto p-0 text-body font-normal text-primary underline underline-offset-4";
const pillClass =
  "inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-success px-3 py-1 text-body font-semibold text-primary";
const headingClass = "text-heading font-semibold text-balance text-(--fl-ink)";
// The screening result is the one status on this screen: it gets the soft green pill.
const SCREENING_PREFIX = "Visual screening:";

// A fact reads "Label: value". Labels and values share two columns, so stacked
// values start at the same left edge. A line without ": " spans both columns.
function FactList({ lines }: { lines: string[] }) {
  return (
    <ul className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-3 text-body-lg tabular-nums text-(--fl-ink)">
      {lines.map((line, index) => {
        const split = line.indexOf(": ");
        if (split === -1) {
          return (
            <li key={`${index}-${line}`} className="col-span-2">
              {line}
            </li>
          );
        }
        const screening = line.startsWith(SCREENING_PREFIX);
        const value = line.slice(split + 2);
        // A date breaks only after "·" or "–", which keeps a window to two lines.
        const parts = line.startsWith("Address:") ? [value] : value.split(/(?<= [·–]) /);
        return (
          <li
            key={`${index}-${line}`}
            className={cn("col-span-2 grid grid-cols-subgrid", screening ? "items-center" : "items-baseline")}
          >
            <span className="text-right font-medium">{line.slice(0, split + 1)}</span>
            {screening ? (
              <span className={`${pillClass} justify-self-start`}>
                <Check aria-hidden="true" className="size-4" />
                {value}
              </span>
            ) : (
              <span>
                {parts.length === 1 ? value : parts.map((part, partIndex) => (
                  <Fragment key={`${partIndex}-${part}`}>
                    <span className="inline-block">{part}</span>{" "}
                  </Fragment>
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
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

      <div className="grid gap-10 xl:mx-auto xl:w-fit xl:grid-cols-[repeat(2,minmax(0,26rem))] xl:gap-x-16">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start xl:col-span-2 xl:gap-8">
          {photoUrl === null ? null : (
            // The signed url expires, so a plain img reads it without a next/image loader.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt="Food photo"
              ref={(node) => {
                if (node !== null && node.complete) readOrientation(node);
              }}
              onLoad={(event) => readOrientation(event.currentTarget)}
              className={cn(
                "shrink-0 rounded-lg object-cover",
                portrait ? "aspect-[3/4] w-48" : "aspect-video w-full max-w-md",
              )}
            />
          )}
          <div className="flex max-w-xl flex-col gap-2">
            <h2 className="text-2xl font-semibold text-balance text-(--fl-ink) sm:text-title">{foodName}</h2>
            <p className="text-body-lg text-pretty tabular-nums text-(--fl-muted)">{summary}</p>
            <p className="text-body text-pretty text-(--fl-ink)">
              {photoUrl === null ? (
                <span className="text-(--fl-muted)">Photo preview unavailable</span>
              ) : (
                <>
                  Food photo attached
                  {" · "}
                  <Button asChild variant="link" className={linkClass}>
                    <a href={photoUrl} target="_blank" rel="noopener noreferrer">
                      View photo
                    </a>
                  </Button>
                </>
              )}
            </p>
          </div>
        </div>

        <section className="flex max-w-md flex-col gap-4">
          <h3 className={headingClass}>Photo &amp; safety</h3>
          <FactList lines={safetyLines} />
        </section>

        <section className="flex max-w-md flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className={headingClass}>Pickup details</h3>
            <Button
              type="button"
              variant="link"
              className={linkClass}
              onClick={onEdit}
              disabled={posting}
            >
              <Pencil aria-hidden="true" className="size-4" />
              Edit details
            </Button>
          </div>
          <FactList lines={pickupLines} />
        </section>

        <div className="flex max-w-md flex-col gap-3 xl:col-span-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body-lg text-(--fl-ink)">
            <input
              type="checkbox"
              className={checkboxClass}
              {...(onConfirmedChange === undefined
                ? {}
                : {
                    checked: confirmed,
                    onChange: (event) => onConfirmedChange(event.target.checked),
                  })}
            />
            I confirm this information is true and complete.
          </label>
          <p className="text-body text-pretty text-(--fl-muted)">
            Posting generates a secure QR label and makes your donation available to the
            organization.
          </p>
        </div>
      </div>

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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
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
        <p className="text-body text-pretty text-(--fl-muted)">
          Posting is enabled only after all required fields and the confirmation are complete.
        </p>
      </div>
    </div>
  );
}
