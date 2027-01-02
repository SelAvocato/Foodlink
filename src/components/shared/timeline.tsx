"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type TimelineImage = { src: string; label: string; caption?: string };

export type TimelineStep = {
  title: string;
  detail: string;
  done: boolean;
  /** Photos shown under the detail line (p13). Omit or leave empty when none are stored. */
  images?: TimelineImage[];
};

type OpenPhoto = { images: TimelineImage[]; index: number };

const ROUND_BUTTON =
  "grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

/** Donation journey (p13). Done/Pending is written for screen readers. */
export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <>
      <ol className="isolate">
        {steps.map((s, i) => {
          const images = s.images ?? [];
          return (
            <li key={s.title} className="relative flex gap-4 pb-[54px] last:pb-0">
              {i < steps.length - 1 ? (
                <span aria-hidden className={cn("absolute bottom-0 left-[11px] top-6 w-0.5", s.done && steps[i + 1]?.done ? "bg-primary" : "bg-border")} />
              ) : null}
              <span
                aria-hidden
                className={cn("z-10 grid size-6 shrink-0 place-items-center rounded-full", s.done ? "bg-primary text-primary-foreground" : "bg-border")}
              >
                {s.done ? <Check className="size-4" /> : null}
              </span>
              <div>
                <p className={cn("text-base font-semibold leading-6", s.done ? "text-foreground" : "text-muted-foreground")}>
                  {s.title}
                  <span className="sr-only">{s.done ? " — completed" : " — pending"}</span>
                </p>
                <p className="whitespace-pre-line text-sm leading-5 text-muted-foreground">{s.detail}</p>
                {images.length > 0 ? (
                  <PhotoThumbnails images={images} />
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Thumbnails that open in a full-screen viewer (journey steps and the food card). */
export function PhotoThumbnails({ images }: { images: TimelineImage[] }) {
  const [open, setOpen] = useState<OpenPhoto | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isOpen = open !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const selected = open ? open.images[open.index] : null;
  const total = open ? open.images.length : 0;
  const hasPrev = open !== null && open.index > 0;
  const hasNext = open !== null && open.index < total - 1;

  function go(delta: -1 | 1) {
    setOpen((o) => {
      if (!o) return o;
      const next = o.index + delta;
      if (next < 0 || next >= o.images.length) return o;
      return { ...o, index: next };
    });
  }

  return (
    <>
      <ul className="mt-3 flex flex-wrap items-end gap-3">
        {images.map((img, n) => (
          <li key={img.label}>
            <button
              type="button"
              onClick={() => setOpen({ images, index: n })}
              aria-label={[`View ${img.label} larger`, img.caption && `uploaded ${img.caption}`].filter(Boolean).join(", ")}
              className="flex flex-col items-start gap-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.src}
                alt=""
                className="block h-auto max-h-48 w-auto max-w-48 rounded-sm border border-border object-contain"
              />
              <span className="max-w-48 text-xs leading-4 text-muted-foreground tabular-nums">
                {img.caption ?? img.label}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            go(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            go(1);
          }
        }}
        aria-label={selected ? selected.label : "Photo"}
        className="m-0 h-dvh max-h-none w-dvw max-w-none items-center justify-center border-0 bg-transparent p-0 backdrop:bg-black open:flex"
      >
        {selected ? (
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={selected.src} alt={selected.label} className="max-h-[85dvh] max-w-[90dvw] object-contain" />
            <p className="text-sm text-white">
              {selected.label}
              {total > 1 && open ? `, ${open.index + 1} of ${total}` : ""}
            </p>
          </div>
        ) : null}
        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous photo"
              aria-disabled={!hasPrev}
              className={cn(ROUND_BUTTON, "absolute left-4 top-1/2 -translate-y-1/2", !hasPrev && "opacity-30 hover:bg-white/10")}
            >
              <ChevronLeft className="size-6" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next photo"
              aria-disabled={!hasNext}
              className={cn(ROUND_BUTTON, "absolute right-4 top-1/2 -translate-y-1/2", !hasNext && "opacity-30 hover:bg-white/10")}
            >
              <ChevronRight className="size-6" aria-hidden />
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(null)}
          aria-label="Close photo"
          className={cn(ROUND_BUTTON, "absolute right-4 top-4")}
        >
          <X className="size-6" aria-hidden />
        </button>
      </dialog>
    </>
  );
}
