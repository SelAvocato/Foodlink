import { describe, expect, it } from "vitest";
import { nextSort } from "./sortable-table-logic";

describe("nextSort", () => {
  it("starts ascending on the first click", () => {
    expect(nextSort(null, "portions")).toEqual({ key: "portions", direction: "asc" });
  });

  it("goes descending on the second click of the same column", () => {
    expect(nextSort({ key: "portions", direction: "asc" }, "portions")).toEqual({
      key: "portions",
      direction: "desc",
    });
  });

  it("returns to the default order on the third click", () => {
    expect(nextSort({ key: "portions", direction: "desc" }, "portions")).toBeNull();
  });

  it("starts a different column ascending, whatever the current direction", () => {
    expect(nextSort({ key: "portions", direction: "desc" }, "code")).toEqual({
      key: "code",
      direction: "asc",
    });
  });
});
