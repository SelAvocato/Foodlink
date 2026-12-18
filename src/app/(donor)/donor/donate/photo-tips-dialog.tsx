"use client";

import type { ReactNode } from "react";
import { Check, CircleQuestionMark, X } from "lucide-react";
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

type Box = { x: number; y: number; w: number; h: number };

/** A can with a label band: the stand-in for any packaged food. */
function Can({ x, y, w, h }: Box) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={w * 0.14} />
      <line x1={x} x2={x + w} y1={y + h * 0.3} y2={y + h * 0.3} />
      <line x1={x} x2={x + w} y1={y + h * 0.72} y2={y + h * 0.72} />
      <line x1={x + w * 0.2} x2={x + w * 0.8} y1={y + h * 0.45} y2={y + h * 0.45} />
      <line x1={x + w * 0.2} x2={x + w * 0.6} y1={y + h * 0.58} y2={y + h * 0.58} />
    </g>
  );
}

/** The camera frame every drawing sits in. Lines use currentColor, so the tile sets the color. */
function Scene({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-auto w-full"
    >
      <rect x="8" y="8" width="144" height="104" rx="8" />
      {children}
    </svg>
  );
}

type Tip = { title: string; text: string; good: ReactNode; avoid: ReactNode };

const TIPS: Tip[] = [
  {
    title: "Show the whole item and its label",
    text: "Keep the package fully in the frame so the label can be read.",
    good: <Can x={58} y={24} w={44} h={72} />,
    avoid: (
      <>
        <path d="M96 112 V52 Q96 44 104 44 H132 Q140 44 140 52 V112" />
        <line x1="96" x2="140" y1="62" y2="62" />
        <line x1="96" x2="140" y1="96" y2="96" />
        <line x1="104" x2="132" y1="76" y2="76" />
        <line x1="104" x2="124" y1="86" y2="86" />
      </>
    ),
  },
  {
    title: "Use bright, even light",
    text: "Daylight or a well-lit room works best. Avoid shadows and glare across the label.",
    good: (
      <>
        <Can x={50} y={30} w={44} h={72} />
        <circle cx="126" cy="30" r="8" />
        <line x1="126" x2="126" y1="15" y2="18" />
        <line x1="126" x2="126" y1="42" y2="45" />
        <line x1="111" x2="114" y1="30" y2="30" />
        <line x1="138" x2="141" y1="30" y2="30" />
      </>
    ),
    avoid: (
      <>
        <Can x={58} y={24} w={44} h={72} />
        <polygon points="8,112 8,40 100,112" fill="currentColor" fillOpacity={0.25} stroke="none" />
        <ellipse cx="90" cy="46" rx="5" ry="2.5" fill="currentColor" fillOpacity={0.35} stroke="none" />
      </>
    ),
  },
  {
    title: "Get close and hold steady",
    text: "Fill most of the frame and keep still until the photo is taken.",
    good: <Can x={46} y={14} w={68} h={92} />,
    avoid: (
      <>
        <Can x={96} y={72} w={18} h={30} />
        <g strokeDasharray="3 3" strokeOpacity={0.6}>
          <Can x={100} y={69} w={18} h={30} />
        </g>
      </>
    ),
  },
  {
    title: "Keep people out of the frame",
    text: "Photos must not show identifiable faces. Put the food on a plain surface.",
    good: (
      <>
        <Can x={58} y={24} w={44} h={72} />
        <line x1="24" x2="136" y1="96" y2="96" />
      </>
    ),
    avoid: (
      <>
        <Can x={30} y={40} w={36} h={56} />
        <circle cx="118" cy="44" r="11" />
        <path d="M92 100 Q92 68 118 68 Q144 68 144 100" />
      </>
    ),
  },
];

function Pair({ good, avoid }: { good: ReactNode; avoid: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <figure className="flex flex-col gap-2">
        <div className="rounded-xl border border-primary bg-success p-2 text-primary">
          <Scene>{good}</Scene>
        </div>
        <figcaption className="flex items-center gap-1.5 text-body font-medium text-(--fl-ink)">
          <Check aria-hidden="true" className="size-4 text-primary" />
          Good
        </figcaption>
      </figure>
      <figure className="flex flex-col gap-2">
        <div className="rounded-xl border border-danger bg-error p-2 text-danger">
          <Scene>{avoid}</Scene>
        </div>
        <figcaption className="flex items-center gap-1.5 text-body font-medium text-(--fl-ink)">
          <X aria-hidden="true" className="size-4 text-danger" />
          Avoid
        </figcaption>
      </figure>
    </div>
  );
}

/** Photo tips for the donor: a labelled button that opens a dialog of good and bad examples. */
export function PhotoTipsDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-sm text-body font-medium text-primary outline-none hover:text-(--fl-ink) focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CircleQuestionMark aria-hidden="true" className="size-4 shrink-0" />
          How to take a good photo
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-2xl p-6 sm:p-8">
        <DialogHeader className="pr-12">
          <DialogTitle>How to take a good photo</DialogTitle>
          <DialogDescription>
            A clear photo helps the screening work. The AI looks for visible warning signs. It does
            not certify food as safe.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-2 grid gap-8 sm:grid-cols-2">
          {TIPS.map((tip) => (
            <section key={tip.title} className="flex flex-col gap-3">
              <div>
                <h3 className="text-body-lg font-semibold text-(--fl-ink)">{tip.title}</h3>
                <p className="mt-1 text-body text-(--fl-muted)">{tip.text}</p>
              </div>
              <Pair good={tip.good} avoid={tip.avoid} />
            </section>
          ))}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" size="lg">
              Got it
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
