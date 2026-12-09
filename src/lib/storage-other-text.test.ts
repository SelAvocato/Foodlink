import { describe, expect, it } from "vitest";
import { cleanStorageOtherText } from "./storage-other-text";

describe("cleanStorageOtherText", () => {
  it("removes tags and trims", () => {
    expect(cleanStorageOtherText("<b>cool</b> box")).toBe("cool box");
    expect(cleanStorageOtherText("  cool box  ")).toBe("cool box");
  });

  it("returns null for blank, tags-only, null and undefined", () => {
    expect(cleanStorageOtherText("   ")).toBeNull();
    expect(cleanStorageOtherText("<b></b>")).toBeNull();
    expect(cleanStorageOtherText(null)).toBeNull();
    expect(cleanStorageOtherText(undefined)).toBeNull();
  });
});
