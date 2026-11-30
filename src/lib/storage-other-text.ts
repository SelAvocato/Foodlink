import { stripMarkup } from "@/lib/plain-text";

/** Tags go first: stripMarkup removes angle brackets but keeps the tag names. */
const HTML_TAG = /<[^>]*>/g;

/**
 * The description as it is stored: tags removed, plain text, trimmed. A blank
 * result is null, because the database CHECK needs 1 to 120 characters.
 */
export function cleanStorageOtherText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = stripMarkup(value.replace(HTML_TAG, ""));
  return text === "" ? null : text;
}
