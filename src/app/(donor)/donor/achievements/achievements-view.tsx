"use client";

import { useEffect, useState } from "react";
import { PageBand } from "@/components/shared/page-band";
import { PageSkeleton, ProblemCard, Skeleton } from "@/components/shared";
import type { DonorAchievementTotals } from "@/server/donor/donor-achievements";
import { AchievementsContent } from "./achievements-content";
import { REQUEST_TIMEOUT_MS, parseAchievementTotals } from "./achievements-logic";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; totals: DonorAchievementTotals };

async function loadAchievements(): Promise<DonorAchievementTotals | null> {
  try {
    const response = await fetch("/api/donor/achievements", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return parseAchievementTotals(body);
  } catch {
    return null;
  }
}

function AchievementsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageSkeleton label="Loading your achievements">
        <div className="grid divide-y divide-border border-b border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {[0, 1, 2].map((slot) => (
            <div key={slot} className="flex flex-col gap-2 py-6 lg:px-6 lg:py-10 lg:first:pl-0">
              <div className="flex items-center gap-4">
                <Skeleton className="size-12 bg-border" />
                <Skeleton className="h-14 w-24 bg-border" />
              </div>
              <Skeleton className="h-7 w-44 bg-border" />
            </div>
          ))}
        </div>
        <div className="flex items-start gap-4 py-8">
          <Skeleton className="size-12 shrink-0 bg-border" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-40 bg-border" />
            <Skeleton className="h-5 w-64 bg-border" />
          </div>
        </div>
      </PageSkeleton>
    </div>
  );
}

export function AchievementsView() {
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void loadAchievements().then((totals) => {
      if (!active) return;
      setLoad(totals === null ? { status: "error" } : { status: "ready", totals });
    });
    return () => {
      active = false;
    };
  }, [retry]);

  function retryLoad() {
    setLoad({ status: "loading" });
    setRetry((value) => value + 1);
  }

  return (
    <div className="text-foreground">
      <PageBand
        title="Your achievements"
        description="What your completed donations have added up to."
      />
      {load.status === "loading" ? <AchievementsSkeleton /> : null}
      {load.status === "error" ? (
        <div className="mx-auto w-full max-w-6xl pt-5">
          <ProblemCard
            tone="failed"
            title="Your achievements could not be loaded"
            actionLabel="Try again"
            onAction={retryLoad}
          >
            Check your connection and try again.
          </ProblemCard>
        </div>
      ) : null}
      {load.status === "ready" ? <AchievementsContent totals={load.totals} /> : null}
    </div>
  );
}
