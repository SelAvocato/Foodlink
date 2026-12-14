import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Breadcrumb, type Crumb } from "@/components/shared/breadcrumb";
import {
  PhotoThumbnails,
  Timeline,
  type TimelineImage,
  type TimelineStep,
} from "@/components/shared/timeline";
import type { Tone } from "@/components/shared/tones";
import type { WhereFoodWent } from "./tracking-summary-logic";

const PANEL = "rounded-xl border bg-card p-5 md:p-6";
const HEADING = "font-display text-heading";

type FoodCard = {
  mode: "ready" | "waiting" | "hidden";
  went: WhereFoodWent | null;
  photos: TimelineImage[];
};

/** The tracking screen with every value already formatted for display. */
export type TrackingViewProps = {
  title: string;
  crumbs: Crumb[];
  meta: string;
  statusLabel: string;
  statusTone: Tone;
  ended: boolean;
  headline: string;
  note: string | null;
  pickupEndText: string | null;
  journey: TimelineStep[];
  pickup: { windowText: string | null; address: string | null; countdown: string | null };
  volunteerLines: string[] | null;
  foodLines: string[];
  food: FoodCard;
  actions: { showQr: boolean; canCancel: boolean; cancelUnavailableNote: boolean; donateAgain: boolean };
  onShowQr?: () => void;
  onCancel?: () => void;
};

function counted(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}

export function TrackingView(props: TrackingViewProps) {
  const { actions, food, pickup } = props;
  return (
    <div className="text-foreground">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header>
          {/* From md up the donor top bar has the breadcrumb. */}
          <div className="md:hidden">
            <Breadcrumb items={props.crumbs} />
          </div>
          <div className="mt-2 md:mt-0 flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-display">{props.title}</h1>
            <StatusBadge tone={props.statusTone} className={props.ended ? "text-danger" : undefined}>
              {props.statusLabel}
            </StatusBadge>
          </div>
          <p className="mt-1 text-body-lg">{props.meta}</p>
        </header>

        <section
          className={`flex flex-col gap-4 rounded-2xl border p-5 md:flex-row md:items-center md:justify-between md:p-6 ${props.ended ? "border-danger bg-card" : "bg-success"}`}
        >
          <div>
            <h2 className="font-display text-title">{props.headline}</h2>
            {actions.showQr ? (
              props.pickupEndText !== null ? (
                <p className="mt-2 text-body-lg">
                  Pickup window {pickup.countdown === null ? "ended" : "ends"} {props.pickupEndText}. <strong>{pickup.countdown}</strong>
                </p>
              ) : null
            ) : props.note !== null ? (
              <p className="mt-2 text-body-lg">{props.note}</p>
            ) : null}
          </div>
          {actions.showQr ? (
            <Button
              size="lg"
              className="rounded-xl px-6 font-semibold"
              disabled={props.onShowQr === undefined}
              onClick={props.onShowQr}
            >
              Show QR label
            </Button>
          ) : null}
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="flex flex-col gap-6">
            {food.mode === "ready" ? <FoodWent food={food} /> : null}
            <section className={PANEL}>
              <h2 className={HEADING}>Donation journey</h2>
              <div className="mt-4">
                <Timeline steps={props.journey} />
              </div>
            </section>
            {food.mode === "waiting" ? <FoodWent food={food} /> : null}
          </div>

          <aside className="flex flex-col gap-4">
            <div className="divide-y rounded-xl border bg-card">
              <section className="p-5">
                <h2 className={HEADING}>Pickup details</h2>
                {pickup.windowText !== null ? <p className="mt-2 text-body">{pickup.windowText}</p> : null}
                {pickup.address !== null ? <p className="text-body">{pickup.address}</p> : null}
              </section>
              {props.volunteerLines !== null ? (
                <section className="p-5">
                  <h2 className={HEADING}>Your volunteer</h2>
                  {props.volunteerLines.map((line, index) => (
                    <p key={index} className="mt-1 text-body">{line}</p>
                  ))}
                </section>
              ) : null}
              <section className="p-5">
                <h2 className={HEADING}>Food and safety</h2>
                <ul className="mt-2 space-y-1 text-body">
                  {props.foodLines.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              </section>
            </div>

            <div className="flex flex-col gap-2">
              {actions.canCancel ? (
                <Button
                  variant="outline"
                  size="lg"
                  className="rounded-xl"
                  disabled={props.onCancel === undefined}
                  onClick={props.onCancel}
                >
                  Cancel donation
                </Button>
              ) : null}
              {actions.donateAgain ? (
                <Button variant="outline" size="lg" className="rounded-xl" disabled>
                  Donate again
                </Button>
              ) : null}
              <Button variant="outline" size="lg" className="rounded-xl" disabled>
                Message organization
              </Button>
              <Button variant="outline" size="lg" className="rounded-xl" disabled>
                Report an incident
              </Button>
              {actions.cancelUnavailableNote ? (
                <p className="text-body text-muted-foreground">
                  Cancellation is unavailable after a volunteer is assigned.
                </p>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function FoodWent({ food }: { food: FoodCard }) {
  return (
    <section className={PANEL}>
      <h2 className={HEADING}>Where your food went</h2>
      {food.mode === "waiting" ? (
        <p className="mt-2 text-body-lg text-muted-foreground">
          Distribution details appear here after your food is delivered.
        </p>
      ) : food.went === null ? (
        <p className="mt-2 text-body-lg text-danger">
          Distribution details could not be loaded. Reload the page to try again.
        </p>
      ) : (
        <FoodDetails went={food.went} photos={food.photos} />
      )}
    </section>
  );
}

function FoodDetails({ went, photos }: { went: WhereFoodWent; photos: TimelineImage[] }) {
  const parts = [
    { label: "distributed", value: went.distributed, color: "bg-primary" },
    { label: "unusable", value: went.unusable, color: "bg-danger" },
    { label: "not yet recorded", value: went.remaining, color: "bg-border" },
  ];
  return (
    <>
      <div aria-hidden className="mt-4 flex h-4 overflow-hidden rounded-full bg-border">
        {parts.map((part) => (
          <span
            key={part.label}
            className={part.color}
            style={{ width: `${went.donated > 0 ? (part.value / went.donated) * 100 : 0}%` }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2">
            <span aria-hidden className={`size-3 rounded-full ${part.color}`} />
            <span className={HEADING}>{part.value}</span>
            <span className="text-body">{part.label}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-body-lg">{counted(went.peopleServed, "person", "people")} served</p>
      {went.entries.length > 0 ? (
        <ul className="mt-3 divide-y border-y">
          {went.entries.map((entry, index) => (
            <li key={index} className="py-3">
              <p className="text-body-lg font-semibold">{entry.place}</p>
              <p className="text-body">{entry.group}, {entry.date}</p>
              <p className="text-body text-muted-foreground">
                {counted(entry.portions, "portion", "portions")} for {counted(entry.people, "person", "people")}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {went.unusableLines.map((line, index) => (
        <p key={index} className="mt-3 text-body">{line}</p>
      ))}
      {photos.length > 0 ? <PhotoThumbnails images={photos} /> : null}
    </>
  );
}
