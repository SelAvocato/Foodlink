import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

type PostedLabelProps = {
  foodName: string;
  shortCode: string;
  portionsText: string;
  pickupText: string;
  qrSlot: ReactNode;
  onPrint?: () => void;
  onSaveImage?: () => void;
  saveDisabled?: boolean;
  trackHref?: string;
  compact?: boolean;
};

const NEXT_STEPS = [
  "An admin accepts or declines your donation.",
  "An active volunteer is assigned.",
  "The volunteer scans this label and inspects the food.",
  "Track delivery and distribution from My donations.",
];

const actionButtonClass = "w-full sm:w-[14.5rem]";

export function PostedLabel({
  foodName,
  shortCode,
  portionsText,
  pickupText,
  qrSlot,
  onPrint,
  onSaveImage,
  saveDisabled = false,
  trackHref = "/donor/donations",
  compact = false,
}: PostedLabelProps) {
  const labelCard = (
    <section
      className={
        compact
          ? "fl-print-label max-w-md print:max-w-none print:rounded-xl print:border print:bg-card print:p-8"
          : "fl-print-label max-w-md rounded-xl border bg-card p-6 sm:p-8 print:max-w-none"
      }
    >
      <h2 className="text-heading font-semibold text-balance text-foreground">
        FoodLink · Donation label
      </h2>
      <p className="mt-4 text-body text-muted-foreground">
        {shortCode} · {foodName}
      </p>
      <div className="mt-8 flex justify-center">{qrSlot}</div>
      <div className="mt-8 flex flex-col gap-1 text-body text-muted-foreground">
        <p>{portionsText}</p>
        <p>{pickupText}</p>
        <p>Keep this label ready for your volunteer.</p>
      </div>
    </section>
  );

  return (
    <div className={compact ? "flex flex-col gap-8" : "flex flex-col gap-10"}>
      {/* Print shows only the label card, not the page header or the buttons. */}
      <style>{`@media print { body * { visibility: hidden; } .fl-print-label, .fl-print-label * { visibility: visible; } .fl-print-label { position: absolute; top: 0; left: 0; width: 100%; } }`}</style>
      {compact ? (
        <>
          {labelCard}
          <div className="flex flex-col gap-3">
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={onPrint}
              disabled={onPrint === undefined}
            >
              Print label
            </Button>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="w-full"
              onClick={onSaveImage}
              disabled={saveDisabled}
            >
              Save as image
            </Button>
          </div>
        </>
      ) : (
        <>
          <header>
            <h1 className="text-title font-semibold text-balance text-foreground">
              Your donation is posted
            </h1>
            <p className="mt-2 max-w-2xl text-body text-pretty text-muted-foreground">
              The organization can now review your donation.
            </p>
          </header>

          <div className="grid gap-10 xl:mx-auto xl:w-fit xl:grid-cols-[repeat(2,minmax(0,26rem))] xl:gap-x-16">
            {labelCard}

            <section className="flex max-w-md flex-col gap-4">
              <h2 className="text-heading font-semibold text-balance text-foreground">
                What happens next?
              </h2>
              <ol className="list-decimal space-y-2 pl-5 text-body text-foreground">
                {NEXT_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="text-caption text-pretty text-muted-foreground">
                QR access is limited to you, admins, and the assigned volunteer. No raw
                donation IDs are encoded in the QR.
              </p>
            </section>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg" className={actionButtonClass}>
              <Link href={trackHref}>Track donation</Link>
            </Button>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className={actionButtonClass}
              onClick={onPrint}
              disabled={onPrint === undefined}
            >
              Print label
            </Button>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className={actionButtonClass}
              onClick={onSaveImage}
              disabled={saveDisabled}
            >
              Save as image
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
