import { StorageCondition } from "@/contracts/enums";

/** Longest typed description a donor can give when the storage condition is Other. */
export const STORAGE_OTHER_TEXT_MAX = 120;

const LABELS: Record<StorageCondition, string> = {
  [StorageCondition.ROOM_TEMPERATURE]: "Room temperature",
  [StorageCondition.HOT_HELD]: "Hot-held",
  [StorageCondition.REFRIGERATED]: "Refrigerated",
  [StorageCondition.FROZEN]: "Frozen",
  [StorageCondition.OTHER]: "Other",
};

/**
 * The words every screen shows for a storage condition. Other adds the donor's
 * typed text ("Other: Insulated box with ice packs"); a code this list does not
 * know shows as itself.
 */
export function describeStorageCondition(
  condition: string,
  otherText: string | null | undefined,
): string {
  if (condition === StorageCondition.OTHER) {
    const text = otherText?.trim() ?? "";
    return text === "" ? LABELS[StorageCondition.OTHER] : `${LABELS[StorageCondition.OTHER]}: ${text}`;
  }
  return Object.hasOwn(LABELS, condition) ? LABELS[condition as StorageCondition] : condition;
}
