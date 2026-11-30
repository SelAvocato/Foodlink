import { describe, expect, it } from "vitest";
import { saveChecklistSchema } from "./donation-checklist";

const field = saveChecklistSchema.shape.storageOtherText;

describe("storageOtherText limit", () => {
  it("counts the text after tags are removed", () => {
    const result = field.safeParse("<b>" + "a".repeat(120) + "</b>");
    expect(result.success).toBe(true);
    expect(result.data).toBe("a".repeat(120));
  });

  it("refuses 121 plain characters", () => {
    expect(field.safeParse("a".repeat(121)).success).toBe(false);
  });

  it("trims, and passes a tags-only text on as absent for the service to refuse", () => {
    expect(field.safeParse("  cool box  ").data).toBe("cool box");
    const tagsOnly = field.safeParse("<b></b>");
    expect(tagsOnly.success).toBe(true);
    expect(tagsOnly.data).toBeUndefined();
  });

  it("refuses an oversized raw text before any tag removal runs", () => {
    const started = performance.now();
    expect(field.safeParse("<".repeat(100_000)).success).toBe(false);
    expect(field.safeParse("a".repeat(1001)).success).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("allows the field to be absent and refuses a non-string", () => {
    expect(field.safeParse(undefined).success).toBe(true);
    expect(field.safeParse(5).success).toBe(false);
  });
});
