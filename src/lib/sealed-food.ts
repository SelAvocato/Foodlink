/** Sealed packaged food and sealed beverages: the categories with the 5 month rule and the storage condition rule. */
const SEALED_FOOD_CATEGORY_CODES: ReadonlySet<string> = new Set(["PACKAGED_FOOD", "BEVERAGES"]);

export function isSealedFoodCategory(categoryCode: string): boolean {
  return SEALED_FOOD_CATEGORY_CODES.has(categoryCode);
}
