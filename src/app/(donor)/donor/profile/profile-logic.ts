import { z } from "zod";
import { AccountStatus, DonorType } from "@/contracts/enums";
import { DocumentStatus, type DonorProfile } from "@/contracts/donor-profile";
import {
  donorProfileUpdateSchema,
  type DonorProfileUpdateInput,
} from "@/contracts/donor-profile-update";
import { roundPin, type MapPinPoint } from "@/lib/map-pin";

/** Same budget as the donations and overview reads: a hung request must not block the screen. */
export const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Worded like the volunteer screens, with the donor role named instead of volunteer
 * tasks. The route answers 401/403 when the session or the role is wrong, so a
 * "check your connection" line would mislead.
 */
export const SESSION_EXPIRED_MESSAGE =
  "Your session may have ended, or this account cannot view this profile. Sign out and sign in again with your donor account.";

/** The editable fields; `pin` is the map pin row and `form` is anything the schema cannot place. */
export type ProfileField =
  | "contactNumber"
  | "streetLine1"
  | "barangay"
  | "city"
  | "pin"
  | "form";

/** One message per field; a key that is absent is a field the donor got right. */
export type ProfileErrors = Partial<Record<ProfileField, string>>;

/** The form as the inputs show it: strings only, never nulls. */
export type ProfileForm = {
  contactNumber: string;
  streetLine1: string;
  barangay: string;
  city: string;
};

/** What the view shows above the card. `message` is the banner body, never a server message. */
export type ProfileBanner = {
  tone: "success" | "error";
  title: string;
  message?: string;
};

const addressSchema = z
  .strictObject({
    streetLine1: z.string(),
    streetLine2: z.string().nullable(),
    barangay: z.string().nullable(),
    city: z.string(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
  })
  .refine((address) => (address.latitude === null) === (address.longitude === null), {
    message: "latitude and longitude must both be set or both be null",
    path: ["latitude"],
  });

/**
 * The camelCase body both GET and PUT send. Strict on purpose: a field the contract
 * does not list means the body is not a DonorProfile, so the screen must not guess.
 */
const profileSchema = z.strictObject({
  fullName: z.string(),
  businessName: z.string().nullable(),
  donorType: z.enum(DonorType),
  email: z.string(),
  status: z.enum(AccountStatus),
  contactNumber: z.string(),
  address: addressSchema,
  proof: z
    .strictObject({
      documentTypeName: z.string(),
      status: z.enum(DocumentStatus),
    })
    .nullable(),
});

const responseSchema = z.strictObject({ profile: profileSchema });

/** The GET /api/donor/profile body, or null when it is not that response. */
export function parseProfileResponse(body: unknown): DonorProfile | null {
  const parsed = responseSchema.safeParse(body);
  return parsed.success ? parsed.data.profile : null;
}

/** The PUT /api/donor/profile 200 body (the same shape as GET), or null. */
export function parseUpdateResponse(body: unknown): DonorProfile | null {
  return parseProfileResponse(body);
}

/** The form's starting values: a null barangay shows as the empty input. */
export function buildForm(profile: DonorProfile): ProfileForm {
  return {
    contactNumber: profile.contactNumber,
    streetLine1: profile.address.streetLine1,
    barangay: profile.address.barangay ?? "",
    city: profile.address.city,
  };
}

/** The stored pin, or null when the address has none (the two columns come together). */
export function buildPin(profile: DonorProfile): MapPinPoint | null {
  const { latitude, longitude } = profile.address;
  if (latitude === null || longitude === null) return null;
  return { latitude, longitude };
}

/**
 * True when saving would change something. Text is compared trimmed, and the pin
 * after roundPin, because numeric(9,6) cannot store more than six decimals.
 */
export function isDirty(input: {
  form: ProfileForm;
  pin: MapPinPoint | null;
  profile: DonorProfile;
}): boolean {
  const { form, pin, profile } = input;
  if (form.contactNumber.trim() !== profile.contactNumber.trim()) return true;
  if (form.streetLine1.trim() !== profile.address.streetLine1.trim()) return true;
  if (form.barangay.trim() !== (profile.address.barangay ?? "").trim()) return true;
  if (form.city.trim() !== profile.address.city.trim()) return true;

  const loaded = buildPin(profile);
  if (pin === null) return loaded !== null;
  if (loaded === null) return true;
  const rounded = roundPin(pin);
  return rounded.latitude !== loaded.latitude || rounded.longitude !== loaded.longitude;
}

/** The PUT body before validation. streetLine2 is carried through exactly as loaded. */
export type ProfileUpdateBody = {
  contactNumber: string;
  address: {
    streetLine1: string;
    streetLine2?: string;
    barangay?: string;
    city: string;
    latitude: number;
    longitude: number;
  };
};

/**
 * Builds the body the schema accepts: trimmed text, a rounded pin, and streetLine2
 * passed through as it was loaded (a null streetLine2 is omitted, because null is
 * not a value the contract's optional text accepts).
 */
export function buildUpdateBody(input: {
  form: ProfileForm;
  pin: MapPinPoint;
  streetLine2: string | null;
}): ProfileUpdateBody {
  const rounded = roundPin(input.pin);
  const barangay = input.form.barangay.trim();
  return {
    contactNumber: input.form.contactNumber.trim(),
    address: {
      streetLine1: input.form.streetLine1.trim(),
      ...(input.streetLine2 !== null ? { streetLine2: input.streetLine2 } : {}),
      // Registration sends a blank barangay as an absent key; the schema also accepts
      // "" (optionalText turns it into undefined), so both end as NULL.
      ...(barangay !== "" ? { barangay } : {}),
      city: input.form.city.trim(),
      latitude: rounded.latitude,
      longitude: rounded.longitude,
    },
  };
}

function fieldForIssue(path: readonly PropertyKey[]): ProfileField {
  const [head, second] = path;
  if (head === "contactNumber") return "contactNumber";
  if (head === "address") {
    if (second === "streetLine1") return "streetLine1";
    if (second === "barangay") return "barangay";
    if (second === "city") return "city";
    if (second === "latitude" || second === "longitude") return "pin";
  }
  return "form";
}

/**
 * Client-side check with the route's own schema. Only the first message per field
 * is kept, so an input never shows a list.
 */
export function validateUpdateInput(
  body: unknown,
):
  | { ok: true; data: DonorProfileUpdateInput }
  | { ok: false; errors: ProfileErrors } {
  const parsed = donorProfileUpdateSchema.safeParse(body);
  if (parsed.success) return { ok: true, data: parsed.data };

  const errors: ProfileErrors = {};
  for (const issue of parsed.error.issues) {
    const field = fieldForIssue(issue.path);
    if (errors[field] === undefined) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

/** "Name · Business", or just the name when the donor has no business name. */
export function headerTitle(profile: Pick<DonorProfile, "fullName" | "businessName">): string {
  return profile.businessName === null
    ? profile.fullName
    : `${profile.fullName} · ${profile.businessName}`;
}

const DONOR_TYPE_LABELS: Record<DonorType, string> = {
  [DonorType.ESTABLISHMENT]: "Establishment donor",
  [DonorType.INDIVIDUAL]: "Individual donor",
};

export function donorTypeLabel(donorType: DonorType): string {
  return DONOR_TYPE_LABELS[donorType];
}

/** "Active · Approved" for an active account; any other status is one capitalised word. */
export function statusBadge(status: AccountStatus): string {
  if (status === AccountStatus.ACTIVE) return "Active · Approved";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

/**
 * The proof type reads naturally in the sentence only when its second character is
 * lowercase: "Business permit" becomes "business permit", while "DTI certificate"
 * keeps its acronym.
 */
export function lowercaseFirstWhenSecondIsLower(value: string): string {
  if (value.length < 2) return value;
  const second = value.charAt(1);
  if (second !== second.toLowerCase() || second === second.toUpperCase()) return value;
  return value.charAt(0).toLowerCase() + value.slice(1);
}

const PROOF_STATUS_WORDS: Record<DocumentStatus, string> = {
  [DocumentStatus.APPROVED]: "Verified",
  [DocumentStatus.PENDING]: "Under review",
  [DocumentStatus.REJECTED]: "Not accepted",
};

/** The proof line under the card: status word plus the document type, or "no proof". */
export function proofLine(proof: DonorProfile["proof"]): string {
  if (proof === null) return "Proof status: No proof on file";
  const type = lowercaseFirstWhenSecondIsLower(proof.documentTypeName);
  return `Proof status: ${PROOF_STATUS_WORDS[proof.status]} ${type}`;
}

export function savedBanner(): ProfileBanner {
  return { tone: "success", title: "Profile saved" };
}

/** The load failure banner; 401/403 is the session case, everything else offers Try again. */
export function loadFailureBanner(failure: "session" | "error"): ProfileBanner {
  return {
    tone: "error",
    title: "Could not load your profile",
    message:
      failure === "session" ? SESSION_EXPIRED_MESSAGE : "Check your connection and try again.",
  };
}

/**
 * Maps a save failure to its banner. `null` means the request threw (network or the
 * 10-second timeout). The server's own message is never used.
 */
export function saveFailureBanner(status: number | null): ProfileBanner {
  if (status === 401 || status === 403) {
    return { tone: "error", title: "Could not save your profile", message: SESSION_EXPIRED_MESSAGE };
  }
  if (status === 400) {
    return {
      tone: "error",
      title: "Could not save your profile",
      message: "Some details are not valid. Check the fields and try again.",
    };
  }
  if (status === 404) {
    return {
      tone: "error",
      title: "Could not save your profile",
      message: "Your profile was not found.",
    };
  }
  return {
    tone: "error",
    title: "Could not save your profile",
    message: "Your profile could not be saved. Try again.",
  };
}
