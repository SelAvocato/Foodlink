import { z } from "zod";
import { STORAGE_OTHER_TEXT_RAW_MAX, cleanStorageOtherText } from "@/lib/storage-other-text";
import { STORAGE_OTHER_TEXT_MAX } from "@/lib/storage-condition";
import { StorageCondition } from "./enums";

/** The wizard sends a full ISO 8601 datetime with Z or a UTC offset, never a bare local time. */
const isoDateTime = z
  .iso.datetime({ offset: true })
  .transform((value) => new Date(value))
  .optional();

/**
 * One PUT sends the whole checklist. Every field is optional: anything not sent is
 * stored as null (not answered), and the confirmations are only complete when true.
 * Donor id, donation id and completed_at are set by the server, never by the body.
 */
export const saveChecklistSchema = z.strictObject({
  preparedAt: isoDateTime,
  consumeByAt: isoDateTime,
  storageCondition: z.enum(StorageCondition).optional(),
  // The raw text is capped first, so tag removal always runs on a small input;
  // the limit of 120 counts the plain text that is stored: tags removed, then trimmed.
  storageOtherText: z
    .string()
    .max(STORAGE_OTHER_TEXT_RAW_MAX, `Describe the storage condition (up to ${STORAGE_OTHER_TEXT_MAX} characters).`)
    .transform((value) => cleanStorageOtherText(value) ?? undefined)
    .pipe(
      z
        .string()
        .max(STORAGE_OTHER_TEXT_MAX, `Describe the storage condition (up to ${STORAGE_OTHER_TEXT_MAX} characters).`)
        .optional(),
    )
    .optional(),
  storageTemperatureC: z
    .number()
    .min(-50, "Enter a temperature between -50 and 100")
    .max(100, "Enter a temperature between -50 and 100")
    .optional(),
  packagingIntact: z.boolean().optional(),
  allergensConfirmed: z.boolean().optional(),
  notCustomerPlateLeftovers: z.boolean().optional(),
});
export type SaveChecklistInput = z.infer<typeof saveChecklistSchema>;
