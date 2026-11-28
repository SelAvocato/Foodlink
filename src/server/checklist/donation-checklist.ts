import type { SaveChecklistInput } from "@/contracts/donation-checklist";
import { DonationStatus, StorageCondition } from "@/contracts/enums";
import { isConsumeByTooSoon } from "@/lib/min-shelf-life";
import { stripMarkup } from "@/lib/plain-text";
import { isSealedFoodCategory } from "@/lib/sealed-food";

export type ChecklistViolation =
  | "CONSUME_BY_NOT_AFTER_PREPARED"
  | "CONSUME_BY_NOT_AFTER_PICKUP_END"
  | "CONSUME_BY_TOO_SOON"
  | "STORAGE_OTHER_TEXT_REQUIRED";

/** The two food_categories flags, plus the category code, decide which answers this donation needs. */
export type ChecklistFlags = {
  requiresPreparedTime: boolean;
  requiresStorageInfo: boolean;
  categoryCode: string;
};

export type ChecklistAnswers = {
  preparedAt: Date | null;
  consumeByAt: Date | null;
  storageCondition: StorageCondition | null;
  storageTemperatureC: number | null;
  storageOtherText: string | null;
  packagingIntact: boolean | null;
  allergensConfirmed: boolean | null;
  notCustomerPlateLeftovers: boolean | null;
};

export type ChecklistEvaluation = {
  violations: ChecklistViolation[];
  missing: string[];
  complete: boolean;
};

/** The donation row the save path locks: enough to authorise, evaluate and store. */
export type LockedDonation = {
  donorId: string;
  status: DonationStatus;
  pickupEnd: Date | null;
  deletedAt: Date | null;
  categoryCode: string;
  requiresPreparedTime: boolean;
  requiresStorageInfo: boolean;
};

/** The donation row the read path needs: ownership plus the category flags. */
export type ReadDonation = {
  donorId: string;
  pickupEnd: Date | null;
  requiresPreparedTime: boolean;
  requiresStorageInfo: boolean;
  categoryCode: string;
};

export type StoredChecklist = ChecklistAnswers & {
  completedAt: Date | null;
  updatedAt: Date;
};

export type ChecklistUpsert = ChecklistAnswers & {
  completedAt: Date | null;
};

export interface ChecklistTx {
  /** FOR UPDATE: the upsert must not race a pickup-window or status change. */
  getDonationLocked(id: string): Promise<LockedDonation | null>;
  upsertChecklist(donationId: string, row: ChecklistUpsert): Promise<void>;
}

export interface ChecklistStore {
  /** Runs `work` atomically; rolls back if `work` throws. */
  transaction<T>(work: (tx: ChecklistTx) => Promise<T>): Promise<T>;
  /** Plain reads outside any transaction: what GET needs, without taking a lock. */
  readDonation(id: string): Promise<ReadDonation | null>;
  readChecklist(donationId: string): Promise<StoredChecklist | null>;
}

/** Saving progress is allowed while the donation is a draft or already screened. */
const EDITABLE_STATUSES: readonly DonationStatus[] = [DonationStatus.DRAFT, DonationStatus.SCREENED];

/**
 * Fields the category does not use are evaluated and stored as null, so an answer
 * the category never asks for (a prepared time on packaged food) cannot count
 * towards completeness. Sealed food keeps its storage answers even though its
 * category has no storage flag: the storage condition rule is a team rule.
 */
export function normalizeAnswers(
  category: ChecklistFlags,
  answers: Partial<ChecklistAnswers>,
): ChecklistAnswers {
  const keepsStorage = category.requiresStorageInfo || isSealedFoodCategory(category.categoryCode);
  const storageCondition = keepsStorage ? answers.storageCondition ?? null : null;
  return {
    preparedAt: category.requiresPreparedTime ? answers.preparedAt ?? null : null,
    consumeByAt: answers.consumeByAt ?? null,
    storageCondition,
    storageTemperatureC: keepsStorage ? answers.storageTemperatureC ?? null : null,
    storageOtherText:
      storageCondition === StorageCondition.OTHER ? toStorageOtherText(answers.storageOtherText) : null,
    packagingIntact: answers.packagingIntact ?? null,
    allergensConfirmed: answers.allergensConfirmed ?? null,
    notCustomerPlateLeftovers: answers.notCustomerPlateLeftovers ?? null,
  };
}

/** Tags go first: the shared helper removes angle brackets but keeps the tag names. */
const HTML_TAG = /<[^>]*>/g;

/** Plain text, trimmed; a blank answer is null because the CHECK needs 1 to 120 characters. */
function toStorageOtherText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = stripMarkup(value.replace(HTML_TAG, ""));
  return text === "" ? null : text;
}

/**
 * The application mirror of fn_assert_checklist_rules and the checklist CHECK
 * constraints in db/baseline/001_schema.sql. Violations refuse the save; missing
 * only keeps completed_at null, so the donor can save progress.
 *
 * `shelfLife` and `sealedStorage` are only passed by the save path: the read and
 * posting paths keep their previous behaviour until the rules are extended to them.
 */
export function evaluateChecklist(
  category: ChecklistFlags,
  answers: Partial<ChecklistAnswers>,
  pickupEnd: Date | null,
  shelfLife?: { categoryCode: string; now: Date },
  sealedStorage?: boolean,
): ChecklistEvaluation {
  const normalised = normalizeAnswers(category, answers);

  const violations: ChecklistViolation[] = [];
  // CHECK checklist_consume_after_prepared: consume_by_at > prepared_at when both are set.
  if (normalised.preparedAt !== null && normalised.consumeByAt !== null && normalised.consumeByAt <= normalised.preparedAt) {
    violations.push("CONSUME_BY_NOT_AFTER_PREPARED");
  }
  // fn_assert_checklist_rules (line 890): consume_by_at <= pickup_end is refused
  // whenever the pickup window exists, completed or not.
  if (pickupEnd !== null && normalised.consumeByAt !== null && normalised.consumeByAt <= pickupEnd) {
    violations.push("CONSUME_BY_NOT_AFTER_PICKUP_END");
  }
  // Sealed packaged food and beverages need more than five months left.
  if (shelfLife !== undefined && isConsumeByTooSoon(shelfLife.categoryCode, normalised.consumeByAt, shelfLife.now)) {
    violations.push("CONSUME_BY_TOO_SOON");
  }
  // CHECK checklist_storage_other_text: OTHER needs a 1 to 120 character description.
  if (normalised.storageCondition === StorageCondition.OTHER && normalised.storageOtherText === null) {
    violations.push("STORAGE_OTHER_TEXT_REQUIRED");
  }

  const missing: string[] = [];
  // CHECK checklist_confirmations_required: completed_at needs consume_by_at and
  // the three confirmations to be TRUE (a false confirmation is "not answered").
  if (normalised.consumeByAt === null) missing.push("consumeByAt");
  if (normalised.packagingIntact !== true) missing.push("packagingIntact");
  if (normalised.allergensConfirmed !== true) missing.push("allergensConfirmed");
  if (normalised.notCustomerPlateLeftovers !== true) missing.push("notCustomerPlateLeftovers");
  // fn_assert_checklist_rules (lines 895-900): the category flags decide whether
  // prepared time and storage condition + temperature are required.
  if (category.requiresPreparedTime && normalised.preparedAt === null) missing.push("preparedAt");
  // Sealed food needs the condition on save only (sealedStorage is a save-path argument).
  if ((category.requiresStorageInfo || sealedStorage === true) && normalised.storageCondition === null) {
    missing.push("storageCondition");
  }
  if (category.requiresStorageInfo && normalised.storageTemperatureC === null) missing.push("storageTemperatureC");
  // Named here too so the read and posting paths can tell the donor what to answer.
  if (normalised.storageCondition === StorageCondition.OTHER && normalised.storageOtherText === null) {
    missing.push("storageOtherText");
  }

  return { violations, missing, complete: violations.length === 0 && missing.length === 0 };
}

export type SaveChecklistResult =
  | { ok: true; complete: boolean; missing: string[] }
  | { ok: false; error: "NOT_FOUND" | "NOT_EDITABLE" | ChecklistViolation };

/** The documented read shape: dates as ISO strings, built from the row, never the row itself. */
export type ChecklistView = {
  preparedAt: string | null;
  consumeByAt: string | null;
  storageCondition: StorageCondition | null;
  storageOtherText: string | null;
  storageTemperatureC: number | null;
  packagingIntact: boolean | null;
  allergensConfirmed: boolean | null;
  notCustomerPlateLeftovers: boolean | null;
  completedAt: string | null;
  updatedAt: string;
};

export type GetChecklistResult =
  | { ok: true; checklist: ChecklistView | null; complete: boolean; missing: string[] }
  | { ok: false; error: "NOT_FOUND" };

function toView(row: StoredChecklist): ChecklistView {
  return {
    preparedAt: row.preparedAt?.toISOString() ?? null,
    consumeByAt: row.consumeByAt?.toISOString() ?? null,
    storageCondition: row.storageCondition,
    storageOtherText: row.storageOtherText,
    storageTemperatureC: row.storageTemperatureC,
    packagingIntact: row.packagingIntact,
    allergensConfirmed: row.allergensConfirmed,
    notCustomerPlateLeftovers: row.notCustomerPlateLeftovers,
    completedAt: row.completedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Saves the whole checklist (PUT semantics): any field not sent is stored as null.
 * The donation row is locked for the transaction, and nothing is written when a
 * rule is violated. donations.status is never touched here.
 */
export async function saveChecklist(
  deps: { store: ChecklistStore; now?: () => Date },
  args: { donorId: string; donationId: string; input: SaveChecklistInput },
): Promise<SaveChecklistResult> {
  const { donorId, donationId, input } = args;

  return deps.store.transaction(async (tx) => {
    const donation = await tx.getDonationLocked(donationId);
    // Another donor's draft and a discarded draft are the same NOT_FOUND.
    if (!donation || donation.donorId !== donorId || donation.deletedAt !== null) {
      return { ok: false, error: "NOT_FOUND" };
    }
    if (!EDITABLE_STATUSES.includes(donation.status)) {
      return { ok: false, error: "NOT_EDITABLE" };
    }

    const category: ChecklistFlags = {
      requiresPreparedTime: donation.requiresPreparedTime,
      requiresStorageInfo: donation.requiresStorageInfo,
      categoryCode: donation.categoryCode,
    };
    const answers = normalizeAnswers(category, input);
    const evaluation = evaluateChecklist(
      category,
      answers,
      donation.pickupEnd,
      {
        categoryCode: donation.categoryCode,
        now: (deps.now ?? (() => new Date()))(),
      },
      isSealedFoodCategory(donation.categoryCode),
    );
    const firstViolation = evaluation.violations[0];
    if (firstViolation !== undefined) return { ok: false, error: firstViolation };

    await tx.upsertChecklist(donationId, {
      ...answers,
      completedAt: evaluation.complete ? new Date() : null,
    });
    return { ok: true, complete: evaluation.complete, missing: evaluation.missing };
  });
}

/**
 * Reads the checklist for the donor's own, non-deleted donation. No status
 * restriction: a closed donation can still be read, only editing is refused.
 * completeness comes from the same rules the save path uses.
 */
export async function getChecklist(
  deps: { store: ChecklistStore },
  args: { donorId: string; donationId: string },
): Promise<GetChecklistResult> {
  const { donorId, donationId } = args;

  const donation = await deps.store.readDonation(donationId);
  if (!donation || donation.donorId !== donorId) return { ok: false, error: "NOT_FOUND" };

  const stored = await deps.store.readChecklist(donationId);
  const category: ChecklistFlags = {
    requiresPreparedTime: donation.requiresPreparedTime,
    requiresStorageInfo: donation.requiresStorageInfo,
    categoryCode: donation.categoryCode,
  };
  // No row yet: evaluate a blank checklist, so missing lists everything the category needs.
  const evaluation = evaluateChecklist(category, stored ?? {}, donation.pickupEnd);

  return {
    ok: true,
    checklist: stored ? toView(stored) : null,
    complete: evaluation.complete,
    missing: evaluation.missing,
  };
}
