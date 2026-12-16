import { describe, expect, it } from "vitest";
import {
  STORAGE_OTHER_MESSAGE,
  buildChecklistBody,
  messageForChecklistError,
  missingMessages,
  showsStorageFields,
  storageOtherMessage,
  type ChecklistFlags,
  type ChecklistForm,
} from "./checklist-logic";

const form: ChecklistForm = {
  preparedAt: "",
  consumeByAt: "",
  storageCondition: "",
  storageOtherText: "",
  storageTemperature: "",
  allergenCodes: [],
  allergenOtherText: "",
  noneSelected: true,
  packagingIntact: true,
  notCustomerPlateLeftovers: true,
};

const flagsFor = (categoryCode: string, cooked = false): ChecklistFlags => ({
  requiresPreparedTime: cooked,
  requiresStorageInfo: cooked,
  categoryCode,
});
const cooked = flagsFor("COOKED_MEALS", true);
const sealed = flagsFor("PACKAGED_FOOD");

describe("showsStorageFields", () => {
  it("is true for cooked meals and sealed food only", () => {
    expect(showsStorageFields(cooked)).toBe(true);
    expect(showsStorageFields(sealed)).toBe(true);
    expect(showsStorageFields(flagsFor("BEVERAGES"))).toBe(true);
    expect(showsStorageFields(flagsFor("BAKERY"))).toBe(false);
    expect(showsStorageFields(flagsFor("FRESH_PRODUCE"))).toBe(false);
  });
});

describe("buildChecklistBody storage fields", () => {
  it("sends the condition for sealed food, with the temperature optional", () => {
    const body = buildChecklistBody({ ...form, storageCondition: "REFRIGERATED" }, sealed);
    expect(body.storageCondition).toBe("REFRIGERATED");
    expect(body).not.toHaveProperty("storageTemperatureC");
    const withTemp = buildChecklistBody(
      { ...form, storageCondition: "REFRIGERATED", storageTemperature: "4" },
      sealed,
    );
    expect(withTemp.storageTemperatureC).toBe(4);
  });

  it("sends trimmed text with Other and drops it for any other condition", () => {
    const other = buildChecklistBody(
      { ...form, storageCondition: "OTHER", storageOtherText: "  cool box  " },
      sealed,
    );
    expect(other.storageOtherText).toBe("cool box");
    const notOther = buildChecklistBody(
      { ...form, storageCondition: "FROZEN", storageOtherText: "left over" },
      sealed,
    );
    expect(notOther).not.toHaveProperty("storageOtherText");
    const blank = buildChecklistBody({ ...form, storageCondition: "OTHER", storageOtherText: "  " }, sealed);
    expect(blank).not.toHaveProperty("storageOtherText");
  });

  it("keeps cooked meals as before and sends nothing for produce and bakery", () => {
    const cookedBody = buildChecklistBody(
      { ...form, storageCondition: "HOT_HELD", storageTemperature: "65" },
      cooked,
    );
    expect(cookedBody.storageCondition).toBe("HOT_HELD");
    expect(cookedBody.storageTemperatureC).toBe(65);
    for (const code of ["FRESH_PRODUCE", "BAKERY"]) {
      const body = buildChecklistBody(
        { ...form, storageCondition: "OTHER", storageOtherText: "x", storageTemperature: "5" },
        flagsFor(code),
      );
      expect(body).not.toHaveProperty("storageCondition");
      expect(body).not.toHaveProperty("storageOtherText");
      expect(body).not.toHaveProperty("storageTemperatureC");
    }
  });
});

describe("storageOtherMessage", () => {
  it("asks for a description only when Other is chosen without one", () => {
    expect(storageOtherMessage({ ...form, storageCondition: "OTHER" }, sealed)).toBe(STORAGE_OTHER_MESSAGE);
    expect(storageOtherMessage({ ...form, storageCondition: "OTHER", storageOtherText: " " }, cooked)).toBe(
      STORAGE_OTHER_MESSAGE,
    );
    expect(storageOtherMessage({ ...form, storageCondition: "OTHER", storageOtherText: "box" }, sealed)).toBeNull();
    expect(storageOtherMessage({ ...form, storageCondition: "FROZEN" }, sealed)).toBeNull();
    expect(storageOtherMessage({ ...form, storageCondition: "OTHER" }, flagsFor("BAKERY"))).toBeNull();
  });

  it("uses the server's words for the missing code and the refusal", () => {
    expect(STORAGE_OTHER_MESSAGE).toBe("Describe the storage condition (up to 120 characters).");
    expect(missingMessages(["storageOtherText"])).toEqual([STORAGE_OTHER_MESSAGE]);
    expect(messageForChecklistError("STORAGE_OTHER_TEXT_REQUIRED")).toBe(STORAGE_OTHER_MESSAGE);
  });
});
