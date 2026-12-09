import { stripMarkup } from "@/lib/plain-text";

/** The most raw text the API reads before tags are removed; the stored limit of 120 counts the cleaned text. */
export const STORAGE_OTHER_TEXT_RAW_MAX = 1000;

/**
 * A tag cannot contain "<", so each "<" starts at most one short scan and tag
 * removal stays linear even on input made of "<" only.
 */
const HTML_TAG = /<[^<>]*>/g;

/**
 * The description as it is stored: tags removed, plain text, trimmed. A blank
 * result is null, because the database CHECK needs 1 to 120 characters.
 */
export function cleanStorageOtherText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = stripMarkup(value.replace(HTML_TAG, ""));
  return text === "" ? null : text;
}
