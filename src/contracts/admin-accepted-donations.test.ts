import { describe, expect, it } from "vitest";
import { z } from "zod";
import { adminAcceptedDonationsQuerySchema } from "./admin-accepted-donations";

/** The route parses the query string, so every value arrives as text. */
function parse(query: Record<string, string>) {
  return adminAcceptedDonationsQuerySchema.safeParse(query);
}

function fieldErrors(
  result: ReturnType<typeof parse>,
  field: "q" | "page" | "pageSize",
): string[] {
  return result.success ? [] : (z.flattenError(result.error).fieldErrors[field] ?? []);
}

describe("adminAcceptedDonationsQuerySchema", () => {
  it("defaults to page 1, page size 10 and no search", () => {
    const result = parse({});

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ q: undefined, page: 1, pageSize: 10 });
    }
  });

  it("keeps a name search and trims it", () => {
    const result = parse({ q: "  Maria Santos  " });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.q).toBe("Maria Santos");
  });

  it.each(["", "   ", "\t\n"])("treats the blank search %j as no search", (q) => {
    const result = parse({ q });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.q).toBeUndefined();
  });

  it("accepts a 100-character search and rejects 101", () => {
    expect(parse({ q: "a".repeat(100) }).success).toBe(true);

    const tooLong = parse({ q: "a".repeat(101) });
    expect(tooLong.success).toBe(false);
    expect(fieldErrors(tooLong, "q").length).toBeGreaterThan(0);
  });

  it.each(["1", "10000"])("accepts the page boundary %s", (page) => {
    const result = parse({ page });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.page).toBe(Number(page));
  });

  it.each(["0", "10001", "1.5", "abc"])("rejects the page %s", (page) => {
    const result = parse({ page });

    expect(result.success).toBe(false);
    expect(fieldErrors(result, "page").length).toBeGreaterThan(0);
  });

  it.each(["1", "50"])("accepts the page size boundary %s", (pageSize) => {
    const result = parse({ pageSize });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.pageSize).toBe(Number(pageSize));
  });

  it.each(["0", "51", "1.5", "abc"])("rejects the page size %s", (pageSize) => {
    const result = parse({ pageSize });

    expect(result.success).toBe(false);
    expect(fieldErrors(result, "pageSize").length).toBeGreaterThan(0);
  });

  it("refuses the old limit parameter, because the query is strict", () => {
    const result = parse({ limit: "10" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(z.flattenError(result.error).formErrors.join(" ")).toContain("limit");
    }
  });

  it("rejects unknown query fields", () => {
    const result = parse({ status: "ACCEPTED" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(z.flattenError(result.error).formErrors.join(" ")).toContain("status");
    }
  });
});
