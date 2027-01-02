import { SearchX, WifiOff } from "lucide-react";
import Link from "next/link";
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

const ACTION = "w-full rounded-xl px-6 font-semibold sm:w-auto";

/** Something could not be opened or loaded, with one clear way forward: a button or a link. */
export function ProblemCard({
  tone,
  title,
  children,
  actionLabel,
  onAction,
  href,
  headingLevel: Heading = "h1",
}: {
  tone: "missing" | "failed";
  title: string;
  children: ReactNode;
  actionLabel: string;
  headingLevel?: "h1" | "h2";
} & ({ onAction: () => void; href?: never } | { href: string; onAction?: never })) {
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
        <Heading className="font-display text-heading font-semibold md:text-title">{title}</Heading>
      </div>
      <div className="flex flex-col items-start gap-5 p-6 md:p-8">
        <p className="text-body-lg">{children}</p>
        {href !== undefined ? (
          <Button asChild size="lg" className={ACTION}>
            <Link href={href}>{actionLabel}</Link>
          </Button>
        ) : (
          <Button type="button" size="lg" className={ACTION} onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
