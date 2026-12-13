"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { PostedView } from "@/app/(donor)/donor/donate/posted-view";
import { formatDateTime, formatWindow } from "@/app/(donor)/donor/donate/review-logic";
import { REQUEST_TIMEOUT_MS, statusLabel } from "@/app/(donor)/donor/donations/donations-logic";
import { Breadcrumb, type Crumb } from "@/components/shared/breadcrumb";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  CANCEL_FAILURE_MESSAGE,
  classifyCancel,
  adoptRenewal,
  classifyLoad,
  PHOTO_RENEW_MS,
  shouldRenewOnVisible,
  labelPickupLines,
  pickupAddress,
  type LoadDecision,
} from "./tracking-screen-logic";
import {
  buildJourney,
  distributionImages,
  foodSafetyLines,
  parseTrackingResponse,
  pickupCountdown,
  shortCode,
  statusTone,
  trackingActions,
  volunteerText,
  type TrackingResponse,
} from "./tracking-logic";
import { foodCardMode, parseWhereFoodWent, statusNote, trackingHeadline } from "./tracking-summary-logic";
import { TrackingView } from "./tracking-view";

const TIME_ZONE = "Asia/Manila";
const LIST_CRUMB: Crumb = { label: "My donations", href: "/donor/donations" };

/** The answer for one id and attempt; null until it arrives or while it reloads. */
type Answer = { key: string; decision: LoadDecision };

/** The label snapshot the QR dialog shows; it survives a reload behind the dialog. */
type QrLabel = {
  donationId: string;
  foodName: string;
  portions: number;
  pickupLines: string[];
};

/** The report and photos for `id`; status null means the request never completed (timeout/network). */
async function loadReport(
  id: string,
): Promise<{ status: number | null; parsed: TrackingResponse | null }> {
  try {
    // The signal also covers the body read below.
    const response = await fetch(`/api/donor/donations/${encodeURIComponent(id)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // An unreadable body keeps its status: a 404 must still read as "not found".
    const body = (await response.json().catch(() => null)) as unknown;
    return { status: response.status, parsed: parseTrackingResponse(body) };
  } catch {
    return { status: null, parsed: null };
  }
}

export function TrackingScreen({ id }: { id: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [qrLabel, setQrLabel] = useState<QrLabel | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // A late answer from an earlier read (or after leaving the page) is dropped.
  const loadRunRef = useRef(0);
  /** When the shown report and its photo links were last loaded (ms). */
  const lastLoadedRef = useRef(0);
  /** One renewal at a time. */
  const renewBusyRef = useRef(false);
  // The confirm button already disables on pending; this drops a second click too.
  const cancelBusyRef = useRef(false);

  const key = `${id}|${attempt}`;

  useEffect(() => {
    loadRunRef.current += 1;
    const mine = loadRunRef.current;
    void loadReport(id).then((result) => {
      if (loadRunRef.current !== mine) return;
      lastLoadedRef.current = Date.now();
      setNowMs(Date.now());
      setAnswer({ key: `${id}|${attempt}`, decision: classifyLoad(result.status, result.parsed) });
    });
    const runs = loadRunRef;
    return () => {
      runs.current += 1;
    };
  }, [id, attempt]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Only the answer for the current id and attempt counts; anything else is loading.
  const decision = answer !== null && answer.key === key ? answer.decision : null;
  const pickup = decision !== null && decision.kind === "ready" ? decision.report.pickup : null;
  const windowText =
    pickup === null || pickup.pickup_start === null || pickup.pickup_end === null
      ? null
      : formatWindow(pickup.pickup_start, pickup.pickup_end, TIME_ZONE);
  const address = pickupAddress(pickup);

  // The photo links last 300 s. While a ready report is shown, renew it every 4
  // minutes (skipped while the tab is hidden) and at once when a hidden tab comes
  // back with an old load. Only a ready reply for the same id and attempt replaces
  // the answer, so the screen never goes back to loading. An open photo viewer keeps
  // the links it was opened with until it is closed (timeline.tsx copies them).
  const ready = decision !== null && decision.kind === "ready";
  useEffect(() => {
    if (!ready) return;
    const renewalKey = `${id}|${attempt}`;
    let active = true;

    function renew() {
      if (renewBusyRef.current) return;
      renewBusyRef.current = true;
      void loadReport(id)
        .then((result) => {
          if (!active) return;
          const next = classifyLoad(result.status, result.parsed);
          if (next.kind !== "ready") return;
          lastLoadedRef.current = Date.now();
          setNowMs(Date.now());
          setAnswer((current) => adoptRenewal(current, renewalKey, next) ?? current);
        })
        .finally(() => {
          renewBusyRef.current = false;
        });
    }

    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      renew();
    }, PHOTO_RENEW_MS);
    function onVisibility() {
      if (document.visibilityState !== "visible") return;
      if (shouldRenewOnVisible(lastLoadedRef.current, Date.now())) renew();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [id, attempt, ready]);

  function handleRetry() {
    setAttempt((value) => value + 1);
  }

  function handleShowQr() {
    if (decision === null || decision.kind !== "ready") return;
    setQrLabel({
      donationId: id,
      foodName: decision.report.donation.food_name ?? "Donation",
      portions: decision.report.donation.portions ?? 0,
      pickupLines: labelPickupLines(windowText, address),
    });
  }

  function handleOpenCancel() {
    setCancelError(null);
    setCancelOpen(true);
  }

  async function handleConfirmCancel() {
    if (cancelBusyRef.current) return;
    cancelBusyRef.current = true;
    setCancelPending(true);
    setCancelError(null);
    try {
      // No body and no Content-Type: the route reads an empty body as "no reason".
      const response = await fetch(`/api/donor/donations/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as unknown;
      const outcome = classifyCancel(response.status, body);
      if (outcome.kind === "ok") {
        setCancelOpen(false);
        setAttempt((value) => value + 1);
        return;
      }
      setCancelError(outcome.message);
      if (outcome.kind === "refused") {
        // The refusal stays on screen while the report reloads behind the dialog.
        setAttempt((value) => value + 1);
      }
    } catch {
      // Timeout or network failure: the generic message; the dialog stays open to retry.
      setCancelError(CANCEL_FAILURE_MESSAGE);
    } finally {
      cancelBusyRef.current = false;
      setCancelPending(false);
    }
  }

  let content: ReactNode;
  if (decision === null) {
    content = (
      <PendingShell>
        <TrackingSkeleton />
      </PendingShell>
    );
  } else if (decision.kind === "not-found") {
    content = (
      <PendingShell>
        <ProblemBox
          title="Donation not found"
          message="We could not find this donation. It may have been removed."
          action={
            <Button asChild variant="outline" size="lg" className="rounded-xl">
              <Link href="/donor/donations">Back to My donations</Link>
            </Button>
          }
        />
      </PendingShell>
    );
  } else if (decision.kind === "error") {
    content = (
      <PendingShell>
        <ProblemBox
          title="Could not load this donation"
          message="Check your connection and try again."
          action={
            <Button variant="outline" size="lg" className="rounded-xl" onClick={handleRetry}>
              Try again
            </Button>
          }
        />
      </PendingShell>
    );
  } else {
    const report = decision.report;
    const photos = decision.photos;
    const now = new Date(nowMs); // Ticks every 30 s; the countdown turns null once the window ends.
    const status = report.donation.status;
    const title = report.donation.food_name ?? "Donation";
    const portions = report.donation.portions ?? 0;
    const meta = [
      `${portions} ${portions === 1 ? "portion" : "portions"}`,
      report.donation.category ?? "",
      shortCode(id),
    ]
      .filter((part) => part !== "")
      .join(", ");
    const mode = foodCardMode(status);
    const ended = mode === "hidden";
    const went = mode === "ready" ? parseWhereFoodWent(report) : null;
    const pickupEnd = pickup?.pickup_end ?? null;
    content = (
      <TrackingView
        title={title}
        crumbs={[LIST_CRUMB, { label: title }]}
        meta={meta}
        statusLabel={statusLabel(status)}
        statusTone={statusTone(status)}
        ended={ended}
        headline={trackingHeadline(status)}
        note={statusNote(status, report.exit?.reason ?? null, went)}
        pickupEndText={pickupEnd === null ? null : formatDateTime(pickupEnd, TIME_ZONE)}
        journey={buildJourney(report, photos, TIME_ZONE)}
        pickup={{ windowText, address, countdown: pickupCountdown(pickupEnd, now) }}
        volunteerLines={ended && report.volunteer === null ? null : volunteerText(report.volunteer)}
        foodLines={foodSafetyLines(report, TIME_ZONE)}
        food={{ mode, went, photos: distributionImages(photos) }}
        actions={{ ...trackingActions(status), donateAgain: ended || status === "CLOSED" }}
        onShowQr={handleShowQr}
        onCancel={handleOpenCancel}
      />
    );
  }

  return (
    <>
      {content}
      <Dialog
        open={qrLabel !== null}
        onOpenChange={(open) => {
          if (!open) setQrLabel(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          {/* The label carries the content; Radix still wants a title for a11y. */}
          <DialogTitle className="sr-only">Donation QR label</DialogTitle>
          {qrLabel !== null ? (
            <PostedView
              donationId={qrLabel.donationId}
              foodName={qrLabel.foodName}
              portions={qrLabel.portions}
              pickupLines={qrLabel.pickupLines}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={(open) => {
          setCancelOpen(open);
          if (!open) setCancelError(null);
        }}
        title="Cancel this donation?"
        description="This cannot be undone. Your donation will be marked as cancelled."
        confirmLabel="Cancel donation"
        cancelLabel="Keep donation"
        tone="destructive"
        error={cancelError ?? undefined}
        pending={cancelPending}
        onConfirm={handleConfirmCancel}
      />
    </>
  );
}

/** The shell for loading and failure states: title, the one crumb, then the body. */
function PendingShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 md:px-6">
        <div className="flex flex-col gap-3">
          <h1 className="font-display text-display">Donation</h1>
          <Breadcrumb items={[LIST_CRUMB]} />
        </div>
        {children}
      </div>
    </main>
  );
}

/** What went wrong, what to do, and one button. */
function ProblemBox({ title, message, action }: { title: string; message: string; action: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-danger bg-card p-5 md:p-6">
      <h2 className="font-display text-heading text-danger">{title}</h2>
      <p className="text-body-lg">{message}</p>
      {action}
    </div>
  );
}

/** Loading placeholder shaped like the page: the status panel, then two columns. */
function TrackingSkeleton() {
  const block = "animate-pulse rounded-xl bg-border motion-reduce:animate-none";
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Loading donation…</span>
      <div aria-hidden className={`h-28 ${block}`} />
      <div aria-hidden className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className={`h-72 ${block}`} />
        <div className="flex flex-col gap-4">
          <div className={`h-56 ${block}`} />
          <div className={`h-40 ${block}`} />
        </div>
      </div>
    </div>
  );
}
