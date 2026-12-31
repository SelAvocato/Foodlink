import { Award, PackageCheck, Users, Utensils } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { DonorAchievementTotals } from "@/server/donor/donor-achievements";

const STATS = [
  { key: "donationsCompleted", label: "Donations completed", Icon: PackageCheck },
  { key: "portionsDonated", label: "Portions donated", Icon: Utensils },
  { key: "peopleServed", label: "People served", Icon: Users },
] as const;

export function AchievementsContent({ totals }: { totals: DonorAchievementTotals }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <ul className="grid divide-y divide-border border-b border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {STATS.map(({ key, label, Icon }) => (
          <li key={key} className="py-6 lg:px-6 lg:py-10 lg:first:pl-0">
            <div className="flex items-center gap-4">
              <Icon aria-hidden className="size-12 shrink-0 text-primary" />
              <p className="text-6xl font-semibold tabular-nums">{totals[key].toLocaleString("en-PH")}</p>
            </div>
            <p className="mt-2 text-lg text-muted-foreground">{label}</p>
          </li>
        ))}
      </ul>
      {totals.donationsCompleted === 0 ? (
        <Button asChild className="mt-6 w-full sm:w-auto sm:min-w-[210px]">
          <Link href="/donor/donate">Donate food</Link>
        </Button>
      ) : null}
      <section className="flex items-start gap-4 py-8">
        <Award aria-hidden className="size-12 shrink-0 text-muted-foreground/50" />
        <div>
          <h2 className="text-heading font-semibold text-muted-foreground">Milestone badges</h2>
          <p className="mt-1 text-pretty text-body text-muted-foreground">
            Badges are awards for reaching donation milestones. They are not available yet.
          </p>
        </div>
      </section>
    </div>
  );
}
