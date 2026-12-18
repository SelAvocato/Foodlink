import { CalendarClock, Camera, ClipboardCheck, PackageCheck } from "lucide-react";

const STEPS = ["Photo", "Safety checklist", "Donation details", "Review & submit"];
const ICONS = [Camera, ClipboardCheck, CalendarClock, PackageCheck];

/** Where the donor is in the four steps. The same currentStep prop as before. */
export function WizardProgress({ currentStep }: { currentStep: 1 | 2 | 3 | 4 }) {
  return (
    <div>
      {/* Below 768 px: a short summary. Screen readers get the full list below instead. */}
      <div aria-hidden="true" className="md:hidden">
        <p className="text-body text-muted-foreground">
          Step {currentStep} of {STEPS.length}
        </p>
        <p className="mt-0.5 font-display text-heading font-semibold">
          {STEPS[currentStep - 1]}
        </p>
        <div className="mt-3 flex gap-1.5">
          {STEPS.map((label, index) => (
            <span
              key={label}
              className={`h-1.5 flex-1 rounded-full ${
                index < currentStep ? "bg-primary" : "bg-border"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="sr-only md:not-sr-only">
        <ol className="isolate grid grid-cols-4">
          {STEPS.map((label, index) => {
            const step = index + 1;
            const active = step === currentStep;
            const completed = step < currentStep;
            const last = step === STEPS.length;
            const Icon = ICONS[index];
            let circle = "border-2 border-input-strong bg-card text-muted-foreground";
            if (completed) circle = "bg-primary text-primary-foreground";
            if (active) circle = "bg-primary text-primary-foreground ring-4 ring-primary/20";
            let text = "text-muted-foreground";
            if (completed) text = "font-medium";
            if (active) text = "font-semibold";
            return (
              <li
                key={label}
                aria-current={active ? "step" : undefined}
                className="relative flex flex-col items-center gap-2 px-2 text-center"
              >
                {last ? null : (
                  <span
                    aria-hidden="true"
                    className={`absolute top-[18px] left-1/2 h-1 w-full ${
                      completed ? "bg-primary" : "bg-border"
                    }`}
                  />
                )}
                <span
                  className={`relative z-10 flex size-10 items-center justify-center rounded-full ${circle}`}
                >
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className={`text-body text-balance ${text}`}>
                  {label}
                  {completed ? <span className="sr-only"> (completed)</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
