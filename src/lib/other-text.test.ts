import { describe, expect, it } from "vitest";

import { cleanOtherText, OTHER_TEXT_RAW_MAX } from "./other-text";
import { cleanStorageOtherText, STORAGE_OTHER_TEXT_RAW_MAX } from "./storage-other-text";

describe("cleanOtherText", () => {
  it("returns null for missing or blank input", () => {
    expect(cleanOtherText(null)).toBeNull();
    expect(cleanOtherText(undefined)).toBeNull();
    expect(cleanOtherText("   ")).toBeNull();
  });

  it("removes tags and trims", () => {
    expect(cleanOtherText("  <b>Sulfur dioxide</b> ")).toBe("Sulfur dioxide");
  });

  it("returns null when only tags were typed", () => {
    expect(cleanOtherText("<i></i>")).toBeNull();
  });

  it("keeps the storage names pointing at the same behaviour", () => {
    expect(cleanStorageOtherText).toBe(cleanOtherText);
    expect(STORAGE_OTHER_TEXT_RAW_MAX).toBe(OTHER_TEXT_RAW_MAX);
  });
});
