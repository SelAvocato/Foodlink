import { SearchX, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Not found is amber, since nothing broke. Only a real failure is red. */
const TONES = {
  missing: {
    card: "border-warning-foreground/30",
    band: "bg-warning text-warning-foreground",
    Icon: SearchX,
  },
  failed: {
    card: "border-danger",
    band: "bg-error text-danger",
    Icon: WifiOff,
  },
} as const;

/** Something could not be opened or loaded, with one clear way forward. */
export function ProblemCard({
  tone,
  title,
  children,
  actionLabel,
  onAction,
}: {
  tone: "missing" | "failed";
  title: string;
  children: ReactNode;
  actionLabel: string;
  onAction: () => void;
}) {
  const { card, band, Icon } = TONES[tone];
  return (
    <div
      role="alert"
      className={`mx-auto max-w-2xl overflow-hidden rounded-3xl border bg-card ${card}`}
    >
      <div className={`flex items-center gap-4 px-6 py-6 md:px-8 ${band}`}>
        <span
          aria-hidden="true"
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-card"
        >
          <Icon className="size-7" />
        </span>
        <h1 className="font-display text-heading font-semibold md:text-title">{title}</h1>
      </div>
      <div className="flex flex-col items-start gap-5 p-6 md:p-8">
        <p className="text-body-lg">{children}</p>
        <Button
          type="button"
          size="lg"
          className="w-full rounded-xl px-6 font-semibold sm:w-auto"
          onClick={onAction}
        >
          {actionLabel}
        </Button>
      </div>
    </div>
  );
}
