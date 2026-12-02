import { describe, expect, it } from "vitest";
import { escapeLikePattern } from "@/lib/like-pattern";

describe("escapeLikePattern", () => {
  it("leaves a plain name unchanged", () => {
    expect(escapeLikePattern("Ana Reyes")).toBe("Ana Reyes");
  });

  it("keeps an empty string empty", () => {
    expect(escapeLikePattern("")).toBe("");
  });

  it("escapes percent and underscore", () => {
    expect(escapeLikePattern("50%_x")).toBe("50\\%\\_x");
  });

  it("escapes a backslash", () => {
    expect(escapeLikePattern("a\\b")).toBe("a\\\\b");
  });

  it("escapes every occurrence", () => {
    expect(escapeLikePattern("%%__")).toBe("\\%\\%\\_\\_");
  });
});
