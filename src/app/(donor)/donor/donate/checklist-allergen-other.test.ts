import { describe, expect, it } from "vitest";

import {
  ALLERGEN_OTHER_MESSAGE,
  allergenDisplayName,
  allergenDraftBody,
  allergenOtherMessage,
  allergenOtherTextFromDraftList,
  deriveInitialForm,
  toggleAllergen,
  toggleNone,
} from "./checklist-logic";

const OTHER_OPTION = { code: "OTHER", name: "Other allergen (specify in description)" };
const MILK_OPTION = { code: "MILK", name: "Milk and dairy" };

function formWith(codes: string[], text = "") {
  return deriveInitialForm({ checklist: null, allergenCodes: codes, allergenOtherText: text });
}

describe("other allergen form state", () => {
  it("keeps the text on a resumed draft only while Other is ticked", () => {
    expect(formWith(["OTHER"], "Lupin").allergenOtherText).toBe("Lupin");
    expect(formWith(["MILK"], "Lupin").allergenOtherText).toBe("");
  });

  it("clears the text when Other is unticked or None is ticked, and keeps it for other allergens", () => {
    const form = formWith(["OTHER"], "Lupin");
    expect(toggleAllergen(form, "OTHER").allergenOtherText).toBe("");
    expect(toggleAllergen(form, "MILK").allergenOtherText).toBe("Lupin");
    expect(toggleNone(form).allergenOtherText).toBe("");
  });
});

describe("allergenOtherMessage", () => {
  it("passes when Other is not ticked", () => {
    expect(allergenOtherMessage(formWith(["MILK"]))).toBeNull();
  });

  it("refuses Other without a description", () => {
    expect(allergenOtherMessage(formWith(["OTHER"], "   "))).toBe(ALLERGEN_OTHER_MESSAGE);
  });

  it("passes Other with a description", () => {
    expect(allergenOtherMessage(formWith(["OTHER"], "Lupin"))).toBeNull();
  });
});

describe("allergenDraftBody", () => {
  it("sends the trimmed text only while Other is ticked", () => {
    expect(allergenDraftBody(formWith(["OTHER", "MILK"], "  Lupin "))).toEqual({
      allergenCodes: ["OTHER", "MILK"],
      allergenOtherText: "Lupin",
    });
    expect(allergenDraftBody(formWith(["MILK"], "Lupin"))).toEqual({ allergenCodes: ["MILK"] });
  });
});

describe("allergenOtherTextFromDraftList", () => {
  const body = {
    drafts: [
      { id: "a", allergenCodes: ["OTHER"], allergenOtherText: "Lupin" },
      { id: "b", allergenCodes: [], allergenOtherText: null },
      { id: "c", allergenCodes: [] },
    ],
  };

  it("reads the text of the wanted draft", () => {
    expect(allergenOtherTextFromDraftList(body, "a")).toBe("Lupin");
  });

  it("returns an empty string for a null, missing, unknown or unreadable entry", () => {
    expect(allergenOtherTextFromDraftList(body, "b")).toBe("");
    expect(allergenOtherTextFromDraftList(body, "c")).toBe("");
    expect(allergenOtherTextFromDraftList(body, "zzz")).toBe("");
    expect(allergenOtherTextFromDraftList("nope", "a")).toBe("");
  });
});

describe("allergenDisplayName", () => {
  it("shows Other: text when a description exists", () => {
    expect(allergenDisplayName(OTHER_OPTION, " Lupin ")).toBe("Other: Lupin");
  });

  it("falls back to the plain labels", () => {
    expect(allergenDisplayName(OTHER_OPTION, "")).toBe("Other allergen");
    expect(allergenDisplayName(MILK_OPTION, "Lupin")).toBe("Milk and dairy");
  });
});
