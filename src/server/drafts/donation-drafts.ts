import { DonationStatus } from "@/contracts/enums";
import type { AccountStatus, DonorType, Role } from "@/contracts/enums";
import type { CreateDraftInput, UpdateDraftInput } from "@/contracts/donation-draft";
import { cleanOtherText } from "@/lib/other-text";
import { safeErrorSummary } from "@/lib/safe-error";
import type { Storage } from "@/lib/storage";

const EDITABLE_STATUSES = [DonationStatus.DRAFT, DonationStatus.SCREENED] as const;

/** The allergens row that needs a typed description. */
export const OTHER_ALLERGEN_CODE = "OTHER";

export interface DraftAllergen {
  allergenId: number;
  otherText: string | null;
}

export interface DraftFields {
  foodName?: string;
  description?: string | null;
  portions?: number;
  foodCategoryId?: number;
}

export interface DraftTx {
  getDonor(userId: string): Promise<{ role: Role; status: AccountStatus; donorType: DonorType | null } | null>;
  getCategory(code: string): Promise<{ id: number; isActive: boolean; allowedForIndividuals: boolean } | null>;
  getAllergens(codes: string[]): Promise<{ id: number; code: string }[]>;
  getDietaryTags(codes: string[]): Promise<{ id: number; code: string }[]>;
  /** The row is inserted without a status: the database default (DRAFT) applies. */
  insertDraft(row: {
    donorId: string;
    foodCategoryId: number;
    foodName: string;
    description: string | null;
    portions: number;
  }): Promise<{ id: string }>;
  getDraft(id: string): Promise<{ donorId: string; status: DonationStatus; foodCategoryId: number } | null>;
  updateDraft(id: string, donorId: string, allowedStatuses: readonly DonationStatus[], fields: DraftFields): Promise<boolean>;
  replaceAllergens(donationId: string, allergens: DraftAllergen[]): Promise<void>;
  replaceDietaryTags(donationId: string, tagIds: number[]): Promise<void>;
  softDeleteDraft(id: string, donorId: string, allowedStatuses: readonly DonationStatus[]): Promise<boolean>;
  /** Retires the donation's active FOOD_PHOTO rows and returns their storage keys (empty if none). */
  softDeleteActiveFoodPhotos(donationId: string): Promise<string[]>;
}

/** A row as the list query returns it: donorId and deletedAt exist for filtering only. */
export interface DraftListRow {
  id: string;
  donorId: string;
  foodName: string;
  description: string | null;
  portions: number;
  status: DonationStatus;
  foodCategoryCode: string;
  allergenCodes: string[];
  allergenOtherText: string | null;
  dietaryTagCodes: string[];
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The documented list shape: an allow-list, built from the row, never the row itself. */
export interface DraftListItem {
  id: string;
  foodName: string;
  description: string | null;
  portions: number;
  status: DonationStatus;
  foodCategoryCode: string;
  allergenCodes: string[];
  allergenOtherText: string | null;
  dietaryTagCodes: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DraftStore {
  /** Runs `work` atomically; rolls back if `work` throws. */
  transaction<T>(work: (tx: DraftTx) => Promise<T>): Promise<T>;
  /** Plain read outside any transaction: the rows the caller is allowed to see. */
  listDrafts(donorId: string): Promise<DraftListRow[]>;
}

/** The Drafts tab never shows more than one screenful. */
export const DRAFT_LIST_LIMIT = 50;
const LISTABLE_STATUSES: readonly DonationStatus[] = [DonationStatus.DRAFT, DonationStatus.SCREENED];

export type CreateDraftResult =
  | { ok: true; donationId: string }
  | {
      ok: false;
      error:
        | "DONOR_NOT_ACTIVE"
        | "UNKNOWN_CATEGORY"
        | "CATEGORY_NOT_ALLOWED"
        | "UNKNOWN_ALLERGEN"
        | "ALLERGEN_OTHER_TEXT_REQUIRED"
        | "UNKNOWN_DIETARY_TAG";
    };

export type UpdateDraftResult =
  | { ok: true }
  | {
      ok: false;
      error:
        | "NOT_FOUND"
        | "NOT_EDITABLE"
        | "CATEGORY_LOCKED"
        | "UNKNOWN_CATEGORY"
        | "CATEGORY_NOT_ALLOWED"
        | "UNKNOWN_ALLERGEN"
        | "ALLERGEN_OTHER_TEXT_REQUIRED"
        | "UNKNOWN_DIETARY_TAG";
    };

export type DiscardDraftResult = { ok: true } | { ok: false; error: "NOT_FOUND" | "NOT_EDITABLE" };

export type DiscardDraftStorage = Pick<Storage, "removeObject">;

/**
 * Best effort: a failed removal must not change the outcome of the discard, and
 * the key never reaches the log. Swallowing the error keeps the loop going with
 * the remaining keys.
 */
async function removeDiscardedPhoto(storage: DiscardDraftStorage, key: string): Promise<void> {
  try {
    await storage.removeObject(key);
  } catch (cleanupError) {
    console.error("discardDraft: failed to remove the discarded photo", { ...safeErrorSummary(cleanupError) });
  }
}

/** Counts must match exactly: an unknown or inactive code never comes back. */
async function resolveCodes(
  tx: DraftTx,
  kind: "allergen" | "dietaryTag",
  codes: string[],
): Promise<
  | { ok: true; rows: { id: number; code: string }[] }
  | { ok: false; error: "UNKNOWN_ALLERGEN" | "UNKNOWN_DIETARY_TAG" }
> {
  const rows = kind === "allergen" ? await tx.getAllergens(codes) : await tx.getDietaryTags(codes);
  if (rows.length !== codes.length) {
    return { ok: false, error: kind === "allergen" ? "UNKNOWN_ALLERGEN" : "UNKNOWN_DIETARY_TAG" };
  }
  return { ok: true, rows };
}

/** The typed text rides only on the OTHER row; text sent with other codes is dropped. */
function toAllergenEntries(
  rows: { id: number; code: string }[],
  otherText: string | null,
): DraftAllergen[] {
  return rows.map((row) => ({
    allergenId: row.id,
    otherText: row.code === OTHER_ALLERGEN_CODE ? otherText : null,
  }));
}

/** OTHER needs the typed text; nothing is written when it is missing. */
function missingOtherText(rows: { code: string }[], otherText: string | null): boolean {
  return rows.some((row) => row.code === OTHER_ALLERGEN_CODE) && otherText === null;
}

function assertCategoryAllowed(
  donorType: DonorType | null,
  category: { id: number; isActive: boolean; allowedForIndividuals: boolean },
): { ok: true } | { ok: false; error: "UNKNOWN_CATEGORY" | "CATEGORY_NOT_ALLOWED" } {
  if (!category.isActive) return { ok: false, error: "UNKNOWN_CATEGORY" };
  if (donorType === "INDIVIDUAL" && !category.allowedForIndividuals) {
    return { ok: false, error: "CATEGORY_NOT_ALLOWED" };
  }
  return { ok: true };
}

export async function createDraft(
  deps: { store: DraftStore },
  args: { donorId: string; input: CreateDraftInput },
): Promise<CreateDraftResult> {
  const { donorId, input } = args;

  return deps.store.transaction(async (tx) => {
    const donor = await tx.getDonor(donorId);
    if (!donor || donor.role !== "DONOR" || donor.status !== "ACTIVE") {
      return { ok: false, error: "DONOR_NOT_ACTIVE" };
    }

    const category = await tx.getCategory(input.foodCategoryCode);
    if (!category) return { ok: false, error: "UNKNOWN_CATEGORY" };
    const categoryCheck = assertCategoryAllowed(donor.donorType, category);
    if (!categoryCheck.ok) return categoryCheck;

    let allergens: DraftAllergen[] = [];
    if (input.allergenCodes) {
      const resolved = await resolveCodes(tx, "allergen", input.allergenCodes);
      if (!resolved.ok) return resolved;
      const otherText = cleanOtherText(input.allergenOtherText);
      if (missingOtherText(resolved.rows, otherText)) {
        return { ok: false, error: "ALLERGEN_OTHER_TEXT_REQUIRED" };
      }
      allergens = toAllergenEntries(resolved.rows, otherText);
    }
    let dietaryTagIds: number[] = [];
    if (input.dietaryTagCodes) {
      const resolved = await resolveCodes(tx, "dietaryTag", input.dietaryTagCodes);
      if (!resolved.ok) return resolved;
      dietaryTagIds = resolved.rows.map((row) => row.id);
    }

    const { id: donationId } = await tx.insertDraft({
      donorId,
      foodCategoryId: category.id,
      foodName: input.foodName,
      description: input.description ?? null,
      portions: input.portions,
    });
    if (input.allergenCodes) await tx.replaceAllergens(donationId, allergens);
    if (input.dietaryTagCodes) await tx.replaceDietaryTags(donationId, dietaryTagIds);

    return { ok: true, donationId };
  });
}

export async function updateDraft(
  deps: { store: DraftStore },
  args: { donorId: string; donationId: string; input: UpdateDraftInput },
): Promise<UpdateDraftResult> {
  const { donorId, donationId, input } = args;

  return deps.store.transaction(async (tx) => {
    const draft = await tx.getDraft(donationId);
    if (!draft || draft.donorId !== donorId) return { ok: false, error: "NOT_FOUND" };
    if (draft.status !== DonationStatus.DRAFT && draft.status !== DonationStatus.SCREENED) {
      return { ok: false, error: "NOT_EDITABLE" };
    }

    // Resolve every code before the first write so a refusal writes nothing.
    let allergens: DraftAllergen[] | null = null;
    if (input.allergenCodes) {
      const resolved = await resolveCodes(tx, "allergen", input.allergenCodes);
      if (!resolved.ok) return resolved;
      const otherText = cleanOtherText(input.allergenOtherText);
      if (missingOtherText(resolved.rows, otherText)) {
        return { ok: false, error: "ALLERGEN_OTHER_TEXT_REQUIRED" };
      }
      allergens = toAllergenEntries(resolved.rows, otherText);
    }
    let dietaryTagIds: number[] | null = null;
    if (input.dietaryTagCodes) {
      const resolved = await resolveCodes(tx, "dietaryTag", input.dietaryTagCodes);
      if (!resolved.ok) return resolved;
      dietaryTagIds = resolved.rows.map((row) => row.id);
    }

    const fields: DraftFields = {};
    if (input.foodCategoryCode !== undefined) {
      const category = await tx.getCategory(input.foodCategoryCode);
      if (!category) return { ok: false, error: "UNKNOWN_CATEGORY" };
      if (category.id !== draft.foodCategoryId) {
        // The same category as the current one is not a change, even in SCREENED.
        if (draft.status !== DonationStatus.DRAFT) return { ok: false, error: "CATEGORY_LOCKED" };
        const donor = await tx.getDonor(donorId);
        if (!donor) return { ok: false, error: "NOT_FOUND" };
        const categoryCheck = assertCategoryAllowed(donor.donorType, category);
        if (!categoryCheck.ok) return categoryCheck;
        fields.foodCategoryId = category.id;
      }
    }
    if (input.foodName !== undefined) fields.foodName = input.foodName;
    if (input.description !== undefined) fields.description = input.description;
    if (input.portions !== undefined) fields.portions = input.portions;

    if (Object.keys(fields).length > 0) {
      const moved = await tx.updateDraft(donationId, donorId, EDITABLE_STATUSES, fields);
      if (!moved) return { ok: false, error: "NOT_EDITABLE" };
    }
    if (allergens !== null) await tx.replaceAllergens(donationId, allergens);
    if (dietaryTagIds !== null) await tx.replaceDietaryTags(donationId, dietaryTagIds);

    return { ok: true };
  });
}

export async function discardDraft(
  deps: { store: DraftStore; storage: DiscardDraftStorage },
  args: { donorId: string; donationId: string },
): Promise<DiscardDraftResult> {
  const { donorId, donationId } = args;

  // The keys are used only after the transaction has committed; a rollback must
  // leave the files alone.
  let retiredKeys: string[] = [];
  const result = await deps.store.transaction(async (tx): Promise<DiscardDraftResult> => {
    const draft = await tx.getDraft(donationId);
    if (!draft || draft.donorId !== donorId) return { ok: false, error: "NOT_FOUND" };
    if (draft.status !== DonationStatus.DRAFT && draft.status !== DonationStatus.SCREENED) {
      return { ok: false, error: "NOT_EDITABLE" };
    }

    const discarded = await tx.softDeleteDraft(donationId, donorId, EDITABLE_STATUSES);
    if (!discarded) return { ok: false, error: "NOT_EDITABLE" };
    // The row lock taken by getDraft holds until the commit, so a retake or a
    // screening cannot add a photo row between the two writes.
    retiredKeys = await tx.softDeleteActiveFoodPhotos(donationId);
    return { ok: true };
  });

  // Commit first, delete second: only now are the retired files safe to remove.
  if (result.ok) {
    for (const key of retiredKeys) await removeDiscardedPhoto(deps.storage, key);
  }
  return result;
}

/**
 * The donor's live drafts (DRAFT or SCREENED, not discarded), newest updated_at
 * first, at most DRAFT_LIST_LIMIT rows. Every filter is re-checked here so a
 * sloppy store still cannot leak another donor's rows.
 */
export async function listDrafts(
  deps: { store: DraftStore },
  args: { donorId: string },
): Promise<DraftListItem[]> {
  const rows = await deps.store.listDrafts(args.donorId);

  return rows
    .filter(
      (row) =>
        row.donorId === args.donorId &&
        row.deletedAt === null &&
        LISTABLE_STATUSES.includes(row.status),
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, DRAFT_LIST_LIMIT)
    .map((row) => ({
      id: row.id,
      foodName: row.foodName,
      description: row.description,
      portions: row.portions,
      status: row.status,
      foodCategoryCode: row.foodCategoryCode,
      allergenCodes: [...row.allergenCodes],
      allergenOtherText: row.allergenOtherText,
      dietaryTagCodes: [...row.dietaryTagCodes],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
}
