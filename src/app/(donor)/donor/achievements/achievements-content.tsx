import { Trophy } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { DonorAchievementTotals } from "@/server/donor/donor-achievements";

const TOTALS = [
  ["donationsCompleted", "Donations completed"],
  ["portionsDonated", "Portions donated"],
  ["peopleServed", "People served"],
] as const;

export function AchievementsContent({ totals }: { totals: DonorAchievementTotals }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 pt-5">
      <dl className="grid gap-5 sm:grid-cols-3">
        {TOTALS.map(([key, label]) => (
          <div key={key}>
            <dt className="text-body text-muted-foreground">{label}</dt>
            <dd className="text-display font-semibold tabular-nums">{totals[key]}</dd>
          </div>
        ))}
      </dl>
      {totals.donationsCompleted === 0 ? (
        <Button asChild className="w-full sm:w-auto sm:min-w-[210px] sm:self-start">
          <Link href="/donor/donate">Donate food</Link>
        </Button>
      ) : null}
      <section aria-labelledby="badges-heading">
        <h2 id="badges-heading" className="text-heading font-semibold">
          Milestone badges
        </h2>
        <Trophy aria-hidden className="mt-3 size-10 text-muted-foreground/50" />
      </section>
    </div>
  );
}
