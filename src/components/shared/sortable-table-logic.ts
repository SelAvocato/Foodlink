export type SortDirection = "asc" | "desc";

export type SortState<K extends string = string> = { key: K; direction: SortDirection };

/** First click sorts ascending, the second descending, the third returns to the default order. */
export function nextSort<K extends string>(
  current: SortState<K> | null,
  key: K,
): SortState<K> | null {
  if (current === null || current.key !== key) return { key, direction: "asc" };
  if (current.direction === "asc") return { key, direction: "desc" };
  return null;
}
