import { PageSkeleton, Skeleton } from "@/components/shared";

/** Shown while a saved draft loads: blocks where the stepper and the step will appear. */
export function WizardLoading() {
  return (
    <PageSkeleton label="Loading your draft">
      <Skeleton className="h-24 rounded-2xl bg-border" />
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-9 w-64 max-w-full bg-border" />
        <Skeleton className="h-5 w-80 max-w-full bg-border" />
      </div>
      <div
        aria-hidden="true"
        className="flex flex-col gap-6 rounded-2xl border bg-card p-6 md:p-8"
      >
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-32 rounded-md bg-border" />
            <Skeleton className="h-12 w-full rounded-xl bg-border" />
          </div>
        ))}
        <Skeleton className="h-12 w-40 rounded-xl bg-border" />
      </div>
    </PageSkeleton>
  );
}
