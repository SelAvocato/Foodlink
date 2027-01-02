import { describe, expect, it } from "vitest";
import type { TrackingReport } from "./tracking-logic";
import {
  adoptRenewal,
  PHOTO_RENEW_MS,
  RENEW_ON_VISIBLE_AFTER_MS,
  shouldRenewOnVisible,
  type KeyedDecision,
  type LoadDecision,
} from "./tracking-screen-logic";

const KEY = "11111111-1111-4111-8111-111111111111|0";
/** The signed links last 300 s (DEFAULT_SIGNED_URL_SECONDS in src/lib/storage.ts). */
const LINK_LIFETIME_MS = 300_000;

function ready(tag: string): LoadDecision {
  return {
    kind: "ready",
    report: { tag } as unknown as TrackingReport,
    photos: {
      pickup: {
        url: `https://signed.example/${tag}`,
        uploadedAt: "2026-11-13T08:00:00.000Z",
      },
      handover: null,
      distribution: [],
    },
  };
}

function shown(decision: LoadDecision, key = KEY): KeyedDecision {
  return { key, decision };
}

describe("adoptRenewal", () => {
  it("replaces a ready answer with a ready renewal for the same id and attempt", () => {
    const next = ready("new");
    expect(adoptRenewal(shown(ready("old")), KEY, next)).toEqual({ key: KEY, decision: next });
  });

  it("keeps the answer when the renewal was for another id or attempt", () => {
    expect(adoptRenewal(shown(ready("old"), "other|1"), KEY, ready("new"))).toBeNull();
  });

  it("keeps the answer when nothing is shown yet", () => {
    expect(adoptRenewal(null, KEY, ready("new"))).toBeNull();
  });

  it("keeps the ready answer when the renewal failed or found nothing", () => {
    expect(adoptRenewal(shown(ready("old")), KEY, { kind: "error" })).toBeNull();
    expect(adoptRenewal(shown(ready("old")), KEY, { kind: "not-found" })).toBeNull();
  });

  it("never replaces an error or not-found screen", () => {
    expect(adoptRenewal(shown({ kind: "error" }), KEY, ready("new"))).toBeNull();
    expect(adoptRenewal(shown({ kind: "not-found" }), KEY, ready("new"))).toBeNull();
  });
});

describe("shouldRenewOnVisible", () => {
  it("renews only when the last load is older than the threshold", () => {
    expect(shouldRenewOnVisible(0, RENEW_ON_VISIBLE_AFTER_MS)).toBe(false);
    expect(shouldRenewOnVisible(0, RENEW_ON_VISIBLE_AFTER_MS + 1)).toBe(true);
    expect(shouldRenewOnVisible(1_000, 2_000)).toBe(false);
  });
});

describe("renewal timing", () => {
  it("renews before the links expire and the visible check fires before the tick", () => {
    expect(PHOTO_RENEW_MS).toBeLessThan(LINK_LIFETIME_MS);
    expect(RENEW_ON_VISIBLE_AFTER_MS).toBeLessThan(PHOTO_RENEW_MS);
  });
});
