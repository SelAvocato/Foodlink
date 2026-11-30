import { describe, expect, it } from "vitest";
import { cleanStorageOtherText } from "./storage-other-text";

describe("cleanStorageOtherText speed", () => {
  it("stays fast on input made only of opening angle brackets", () => {
    const started = performance.now();
    expect(cleanStorageOtherText("<".repeat(100_000))).toBeNull();
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("still removes nested and broken tags", () => {
    expect(cleanStorageOtherText("<<b>x")).toBe("x");
    expect(cleanStorageOtherText("<i><b>ice</b></i> box")).toBe("ice box");
  });
});
