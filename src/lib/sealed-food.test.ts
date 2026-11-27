import { describe, expect, it } from "vitest";
import { isSealedFoodCategory } from "./sealed-food";

describe("isSealedFoodCategory", () => {
  it("is true for sealed packaged food and sealed beverages", () => {
    expect(isSealedFoodCategory("PACKAGED_FOOD")).toBe(true);
    expect(isSealedFoodCategory("BEVERAGES")).toBe(true);
  });

  it("is false for every other category", () => {
    for (const code of ["COOKED_MEALS", "BAKERY", "FRESH_PRODUCE", "", "packaged_food"]) {
      expect(isSealedFoodCategory(code)).toBe(false);
    }
  });
});
