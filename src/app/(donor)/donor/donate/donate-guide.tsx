import { Ban, Check, Info, Store, User, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

const ESTABLISHMENT_ITEMS = [
  "Cooked meals",
  "Bakery items",
  "Fresh produce",
  "Packaged food",
  "Beverages",
];

const INDIVIDUAL_ITEMS = [
  "Sealed packaged food",
  "Sealed beverages",
  "Whole fresh produce only",
];

const NEVER_ACCEPTED_ITEMS = [
  "Opened or partially eaten food",
  "Leftovers from a customer’s plate",
  "Anything past its expiry date",
  "Sealed packaged food or beverages with 5 months or less left before expiry",
];

/** One list. The marks carry the meaning too, so color is never the only signal. */
function ListPanel({
  title,
  items,
  tone,
  Icon,
}: {
  title: string;
  items: string[];
  tone: "accepted" | "never";
  Icon: LucideIcon;
}) {
  const never = tone === "never";
  const Mark = never ? X : Check;
  return (
    <section
      className={`rounded-2xl border p-6 md:p-8 ${never ? "border-danger bg-error" : "bg-card"}`}
    >
      <div className="flex items-center gap-4 lg:min-h-14">
        <span
          aria-hidden="true"
          className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${
            never ? "bg-card text-danger" : "bg-success text-primary"
          }`}
        >
          <Icon className="size-6" />
        </span>
        <h2
          className={`font-display text-heading font-semibold ${
            never ? "text-danger" : "text-primary"
          }`}
        >
          {title}
        </h2>
      </div>
      <ul className={`mt-2 divide-y ${never ? "divide-danger/25" : ""}`}>
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3 py-3 text-body-lg">
            <Mark
              aria-hidden="true"
              className={`mt-1 size-4 shrink-0 ${never ? "text-danger" : "text-primary"}`}
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DonateGuide({
  donorLabel,
  onStart,
}: {
  donorLabel: string;
  onStart: () => void;
}) {
  return (
    <div className="flex flex-col gap-8">
      <header className="-mx-[22px] -mt-[22px] bg-primary text-primary-foreground md:-mx-6 md:-mt-6">
        <div className="mx-auto w-full max-w-[75rem] px-[22px] py-8 md:px-6">
          <span className="inline-flex rounded-full border border-primary-foreground/45 px-3 py-1 text-body font-medium">
            {donorLabel}
          </span>
          <h1 className="mt-4 text-balance text-display font-semibold">What can I donate?</h1>
          <p className="mt-2 text-pretty text-body-lg text-primary-foreground/90">
            Check this list before you start.
          </p>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
        <div className="grid gap-4 lg:grid-cols-3">
          <ListPanel
            title="Accepted from establishments"
            items={ESTABLISHMENT_ITEMS}
            tone="accepted"
            Icon={Store}
          />
          <ListPanel
            title="Accepted from individuals"
            items={INDIVIDUAL_ITEMS}
            tone="accepted"
            Icon={User}
          />
          <ListPanel
            title="Never accepted"
            items={NEVER_ACCEPTED_ITEMS}
            tone="never"
            Icon={Ban}
          />
        </div>

        <div className="flex items-start gap-3 rounded-2xl bg-warning p-5 text-warning-foreground md:p-6">
          <Info aria-hidden="true" className="mt-1 size-5 shrink-0" />
          <div>
            <h2 className="font-display text-heading font-semibold">Your checklist matters.</h2>
            <p className="mt-1 max-w-prose text-body-lg">
              AI checks visible signs only. It cannot confirm bacterial safety,
              temperature history, or allergens. The volunteer will independently
              inspect and photograph the food at pickup.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <Button
            type="button"
            size="lg"
            className="w-full px-6 font-semibold sm:w-auto"
            onClick={onStart}
          >
            Start donation
          </Button>
          <p className="text-body text-muted-foreground">
            Your progress saves as a draft after each step.
          </p>
        </div>
      </div>
    </div>
  );
}
