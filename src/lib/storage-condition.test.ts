import { describe, expect, it } from "vitest";
import { describeStorageCondition } from "./storage-condition";

describe("describeStorageCondition", () => {
  it("labels the four fixed conditions and ignores any typed text", () => {
    expect(describeStorageCondition("ROOM_TEMPERATURE", null)).toBe("Room temperature");
    expect(describeStorageCondition("HOT_HELD", null)).toBe("Hot-held");
    expect(describeStorageCondition("REFRIGERATED", null)).toBe("Refrigerated");
    expect(describeStorageCondition("FROZEN", "ignored")).toBe("Frozen");
  });

  it("adds the typed text to Other", () => {
    expect(describeStorageCondition("OTHER", "Insulated box with ice packs")).toBe(
      "Other: Insulated box with ice packs",
    );
    expect(describeStorageCondition("OTHER", "  cool box  ")).toBe("Other: cool box");
  });

  it("shows plain Other when the text is missing or blank", () => {
    expect(describeStorageCondition("OTHER", null)).toBe("Other");
    expect(describeStorageCondition("OTHER", undefined)).toBe("Other");
    expect(describeStorageCondition("OTHER", "   ")).toBe("Other");
  });

  it("shows an unknown code as itself", () => {
    expect(describeStorageCondition("SOMETHING_NEW", null)).toBe("SOMETHING_NEW");
  });
});
