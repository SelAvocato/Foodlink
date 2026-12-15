"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function HelpSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="py-4 first:pt-0 last:pb-0">
      <h3 className="text-body-lg font-semibold text-(--fl-ink)">{title}</h3>
      <p className="mt-1 text-body text-(--fl-ink)">{children}</p>
    </section>
  );
}

/** Plain-language help for the checklist, opened from the link beside the photo screening row. */
export function ChecklistHelpDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-11 w-fit items-center rounded-sm text-body font-medium text-(--fl-primary) underline underline-offset-4 outline-none hover:text-(--fl-ink) focus-visible:ring-2 focus-visible:ring-primary"
        >
          Why we ask these questions
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl p-6 sm:p-8">
        <DialogHeader className="pr-12">
          <DialogTitle>Why we ask these questions</DialogTitle>
          <DialogDescription>
            Your answers tell the volunteer how the food was kept.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-2 flex flex-col divide-y divide-border">
          <HelpSection title="Time prepared and consume-by">
            Cooked meals and bakery items need the time they were made. Every donation needs the
            last time the food is safe to eat. Sealed packaged food and drinks need more than 5
            months left, and your pickup window in the next step must end before that time.
          </HelpSection>
          <HelpSection title="Storage and temperature">
            Choose how the food was actually kept. If no choice fits, describe it in your own
            words. Cooked meals also need the temperature they were held at; for sealed food and
            drinks it is optional.
          </HelpSection>
          <HelpSection title="Allergens">
            Tick every allergen that applies, or choose None. The volunteer sees this before they
            collect the food.
          </HelpSection>
          <HelpSection title="Final checks">
            Confirm the packaging is intact and clean, and that the food is not opened, partly
            eaten or plate leftovers.
          </HelpSection>
        </div>
        <div className="mt-4 rounded-xl bg-success p-5">
          <p className="text-body-lg font-medium text-(--fl-ink)">
            The AI screens for visible warning signs. It doesn’t certify food as safe.
          </p>
          <p className="mt-1 text-body text-(--fl-ink)">
            A volunteer checks the food again at pickup.
          </p>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" size="lg" className="rounded-xl">
              Got it
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
