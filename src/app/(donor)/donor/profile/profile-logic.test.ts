import { describe, expect, it } from "vitest";
import { AccountStatus, DonorType } from "@/contracts/enums";
import { DocumentStatus, type DonorProfile } from "@/contracts/donor-profile";
import {
  SESSION_EXPIRED_MESSAGE,
  buildForm,
  buildPin,
  buildUpdateBody,
  donorTypeLabel,
  headerTitle,
  isDirty,
  loadFailureBanner,
  lowercaseFirstWhenSecondIsLower,
  parseProfileResponse,
  parseUpdateResponse,
  proofLine,
  saveFailureBanner,
  savedBanner,
  statusBadge,
  validateUpdateInput,
  type ProfileErrors,
  type ProfileForm,
} from "./profile-logic";

const PIN = { latitude: 14.6507, longitude: 121.0495 };

function profile(overrides: Partial<DonorProfile> = {}): DonorProfile {
  return {
    fullName: "Maria Santos",
    businessName: "Green Table Kitchen",
    donorType: DonorType.ESTABLISHMENT,
    email: "maria.santos@example.com",
    status: AccountStatus.ACTIVE,
    contactNumber: "+639175550128",
    address: {
      streetLine1: "18 Mabini Street",
      streetLine2: "Unit 4B",
      barangay: "Central",
      city: "Quezon City",
      latitude: 14.6507,
      longitude: 121.0495,
    },
    proof: { documentTypeName: "Business permit", status: DocumentStatus.APPROVED },
    ...overrides,
  };
}

/** The same profile as it arrives over HTTP. */
function wire(value: DonorProfile): unknown {
  return JSON.parse(JSON.stringify({ profile: value })) as unknown;
}

describe("parseProfileResponse", () => {
  it("reads a valid GET body", () => {
    expect(parseProfileResponse(wire(profile()))).toEqual(profile());
  });

  it("rejects a body that is not the { profile } envelope", () => {
    expect(parseProfileResponse(null)).toBeNull();
    expect(parseProfileResponse({})).toBeNull();
    expect(parseProfileResponse({ profile: null })).toBeNull();
    expect(parseProfileResponse([profile()])).toBeNull();
  });

  it("rejects a wrong donor type or status", () => {
    expect(parseProfileResponse({ profile: { ...profile(), donorType: "CHARITY" } })).toBeNull();
    expect(parseProfileResponse({ profile: { ...profile(), status: "BANNED" } })).toBeNull();
  });

  it("rejects an unknown field instead of guessing", () => {
    const body = { profile: { ...profile(), contactNumberHash: "abc" } };
    expect(parseProfileResponse(body)).toBeNull();
  });

  it("rejects half a map pin", () => {
    const body = {
      profile: {
        ...profile(),
        address: { ...profile().address, longitude: null },
      },
    };
    expect(parseProfileResponse(body)).toBeNull();
  });

  it("accepts a null proof, a null barangay and no pin", () => {
    const body = {
      profile: {
        ...profile(),
        proof: null,
        address: {
          ...profile().address,
          barangay: null,
          latitude: null,
          longitude: null,
        },
      },
    };
    const parsed = parseProfileResponse(body);
    expect(parsed?.proof).toBeNull();
    expect(parsed?.address.barangay).toBeNull();
    expect(parsed?.address.latitude).toBeNull();
  });
});

describe("parseUpdateResponse", () => {
  it("reads the PUT 200 body, which is the same envelope as GET", () => {
    expect(parseUpdateResponse(wire(profile()))).toEqual(profile());
  });

  it("rejects a wrong shape", () => {
    expect(parseUpdateResponse({ profile: { fullName: "Maria Santos" } })).toBeNull();
    expect(parseUpdateResponse({ profile: { ...profile(), proof: { status: "APPROVED" } } })).toBeNull();
  });
});

describe("buildForm and buildPin", () => {
  it("turns a null barangay into the empty input", () => {
    const address = { ...profile().address, barangay: null };
    expect(buildForm(profile({ address }))).toEqual({
      contactNumber: "+639175550128",
      streetLine1: "18 Mabini Street",
      barangay: "",
      city: "Quezon City",
    });
  });

  it("reads the stored pin, or null when the address has none", () => {
    expect(buildPin(profile())).toEqual(PIN);
    const noPin = { ...profile().address, latitude: null, longitude: null };
    expect(buildPin(profile({ address: noPin }))).toBeNull();
  });
});

describe("isDirty", () => {
  const base = { form: buildForm(profile()), pin: PIN, profile: profile() };

  it("is clean when the form still shows the loaded profile", () => {
    expect(isDirty(base)).toBe(false);
  });

  it("ignores surrounding whitespace in the text fields", () => {
    expect(
      isDirty({
        ...base,
        form: {
          contactNumber: "  +639175550128 ",
          streetLine1: " 18 Mabini Street ",
          barangay: " Central ",
          city: " Quezon City ",
        },
      }),
    ).toBe(false);
  });

  it("detects a changed text field", () => {
    expect(isDirty({ ...base, form: { ...base.form, contactNumber: "+639175550129" } })).toBe(true);
    expect(isDirty({ ...base, form: { ...base.form, streetLine1: "20 Mabini Street" } })).toBe(
      true,
    );
    expect(isDirty({ ...base, form: { ...base.form, barangay: "South" } })).toBe(true);
    expect(isDirty({ ...base, form: { ...base.form, city: "Manila" } })).toBe(true);
  });

  it("compares the pin after rounding to six decimals", () => {
    expect(isDirty({ ...base, pin: { latitude: 14.6507004, longitude: 121.0495004 } })).toBe(false);
    expect(isDirty({ ...base, pin: { latitude: 14.650701, longitude: 121.0495 } })).toBe(true);
  });

  it("treats a cleared pin as a change and no pin on both sides as clean", () => {
    expect(isDirty({ ...base, pin: null })).toBe(true);

    const noPin = { ...profile().address, latitude: null, longitude: null };
    const noPinProfile = profile({ address: noPin });
    expect(isDirty({ form: buildForm(noPinProfile), pin: null, profile: noPinProfile })).toBe(
      false,
    );
  });
});

describe("buildUpdateBody", () => {
  it("keeps streetLine2 exactly as loaded", () => {
    const body = buildUpdateBody({
      form: buildForm(profile()),
      pin: PIN,
      streetLine2: "Unit 4B",
    });
    expect(body.address.streetLine2).toBe("Unit 4B");
  });

  it("omits streetLine2 when it was loaded as null", () => {
    const body = buildUpdateBody({ form: buildForm(profile()), pin: PIN, streetLine2: null });
    expect(Object.hasOwn(body.address, "streetLine2")).toBe(false);
  });

  it("trims text and rounds the pin", () => {
    const form: ProfileForm = {
      contactNumber: " +639175550128 ",
      streetLine1: " 18 Mabini Street ",
      barangay: " Central ",
      city: " Quezon City ",
    };
    const body = buildUpdateBody({
      form,
      pin: { latitude: 14.6507004, longitude: 121.0495004 },
      streetLine2: "Unit 4B",
    });
    expect(body).toEqual({
      contactNumber: "+639175550128",
      address: {
        streetLine1: "18 Mabini Street",
        streetLine2: "Unit 4B",
        barangay: "Central",
        city: "Quezon City",
        latitude: 14.6507,
        longitude: 121.0495,
      },
    });
  });

  it("omits a blank barangay, as registration does", () => {
    const body = buildUpdateBody({
      form: { ...buildForm(profile()), barangay: "   " },
      pin: PIN,
      streetLine2: null,
    });
    expect(Object.hasOwn(body.address, "barangay")).toBe(false);
  });

  it("produces a body the update schema accepts", () => {
    const body = buildUpdateBody({ form: buildForm(profile()), pin: PIN, streetLine2: "Unit 4B" });
    const result = validateUpdateInput(body);
    expect(result.ok).toBe(true);
  });
});

describe("validateUpdateInput", () => {
  const form = buildForm(profile());

  function errorsFor(changes: Partial<ProfileForm>, pin = PIN): ProfileErrors {
    const result = validateUpdateInput(
      buildUpdateBody({ form: { ...form, ...changes }, pin, streetLine2: "Unit 4B" }),
    );
    return result.ok ? {} : result.errors;
  }

  it("puts an invalid contact number on its field", () => {
    expect(errorsFor({ contactNumber: "" }).contactNumber).toBe("Enter a valid contact number");
    expect(errorsFor({ contactNumber: "123" }).contactNumber).toBe("Enter a valid contact number");
  });

  it("puts an empty street or city on its field", () => {
    expect(errorsFor({ streetLine1: "   " }).streetLine1).toBe("Enter the street address");
    expect(errorsFor({ city: "" }).city).toBe("Enter the city");
  });

  it("puts a too-long barangay on its field", () => {
    expect(errorsFor({ barangay: "x".repeat(121) }).barangay).toBe("Use at most 120 characters");
  });

  it("puts a bad coordinate on the pin row", () => {
    const errors = errorsFor({}, { latitude: 999, longitude: 121 });
    expect(errors.pin).toBe("Invalid map pin");
  });

  it("keeps only the first message per field", () => {
    const errors = errorsFor({ contactNumber: "", city: "" });
    expect(Object.keys(errors).sort()).toEqual(["city", "contactNumber"]);
  });
});

describe("header and type label", () => {
  it("joins the name and business with a middle dot", () => {
    expect(headerTitle(profile())).toBe("Maria Santos · Green Table Kitchen");
  });

  it("shows only the name when there is no business name", () => {
    expect(headerTitle(profile({ businessName: null }))).toBe("Maria Santos");
  });

  it("names the two donor types", () => {
    expect(donorTypeLabel(DonorType.ESTABLISHMENT)).toBe("Establishment donor");
    expect(donorTypeLabel(DonorType.INDIVIDUAL)).toBe("Individual donor");
  });
});

describe("statusBadge", () => {
  it("reads Active · Approved only for an active account", () => {
    expect(statusBadge(AccountStatus.ACTIVE)).toBe("Active · Approved");
  });

  it("capitalises just the first letter of every other status", () => {
    expect(statusBadge(AccountStatus.PENDING)).toBe("Pending");
    expect(statusBadge(AccountStatus.REJECTED)).toBe("Rejected");
    expect(statusBadge(AccountStatus.SUSPENDED)).toBe("Suspended");
  });
});

describe("the proof line", () => {
  const approved = { documentTypeName: "Business permit", status: DocumentStatus.APPROVED };

  it("words each document status", () => {
    expect(proofLine(approved)).toBe("Proof status: Verified business permit");
    expect(proofLine({ ...approved, status: DocumentStatus.PENDING })).toBe(
      "Proof status: Under review business permit",
    );
    expect(proofLine({ ...approved, status: DocumentStatus.REJECTED })).toBe(
      "Proof status: Not accepted business permit",
    );
  });

  it("says so when there is no proof", () => {
    expect(proofLine(null)).toBe("Proof status: No proof on file");
  });

  it("lowercases the type only when its second character is lowercase", () => {
    expect(lowercaseFirstWhenSecondIsLower("Business permit")).toBe("business permit");
    expect(lowercaseFirstWhenSecondIsLower("DTI certificate")).toBe("DTI certificate");
    expect(lowercaseFirstWhenSecondIsLower("A")).toBe("A");
    expect(proofLine({ documentTypeName: "DTI certificate", status: DocumentStatus.APPROVED })).toBe(
      "Proof status: Verified DTI certificate",
    );
  });
});

describe("banners", () => {
  it("announces a successful save", () => {
    expect(savedBanner()).toEqual({ tone: "success", title: "Profile saved" });
  });

  it("maps a 400 to the field-check message", () => {
    expect(saveFailureBanner(400).message).toBe(
      "Some details are not valid. Check the fields and try again.",
    );
  });

  it("maps 401 and 403 to the session message", () => {
    for (const status of [401, 403]) {
      const banner = saveFailureBanner(status);
      expect(banner.tone).toBe("error");
      expect(banner.message).toBe(SESSION_EXPIRED_MESSAGE);
    }
  });

  it("maps a 404 to the not-found message", () => {
    expect(saveFailureBanner(404).message).toBe("Your profile was not found.");
  });

  it("maps a 500, a network failure and a timeout to the same retry message", () => {
    const expected = "Your profile could not be saved. Try again.";
    expect(saveFailureBanner(500).message).toBe(expected);
    expect(saveFailureBanner(null).message).toBe(expected);
  });

  it("keeps the load banners apart: session versus Try again", () => {
    expect(loadFailureBanner("session").message).toBe(SESSION_EXPIRED_MESSAGE);
    expect(loadFailureBanner("error").message).toBe("Check your connection and try again.");
    expect(loadFailureBanner("error").title).toBe("Could not load your profile");
  });
});
