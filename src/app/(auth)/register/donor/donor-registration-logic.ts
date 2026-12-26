import { ALLOWED_IMAGE_TYPES } from "@/contracts/image";
import { donorRegistrationSchema } from "@/contracts/registration";
import type { DonorType } from "@/contracts/enums";
import { rateLimitMessage, retryAfterMinutes } from "../rate-limit-message";
import {
  MAX_SIGNUP_PROOF_BYTES,
  PROOF_MESSAGE,
  type RegistrationFieldKey,
  type RegistrationResponseOutcome,
} from "../volunteer/registration-form-logic";

export { MAX_SIGNUP_PROOF_BYTES, PROOF_MESSAGE };

/** Shown under the map pin when no pin has been placed. */
export const MAP_PIN_MESSAGE = "Set your location on the map";

/** The keys the donor form can show an error under, plus "form" for anything it cannot place. */
export type DonorRegistrationFieldKey = RegistrationFieldKey | "businessName" | "mapPin";

export type DonorRegistrationFormErrors = Partial<Record<DonorRegistrationFieldKey, string>>;

/** The volunteer answers apply as they are; only the field errors gain the donor keys. */
export type DonorResponseOutcome =
  | Exclude<RegistrationResponseOutcome, { kind: "invalid" }>
  | { kind: "invalid"; errors: DonorRegistrationFormErrors };

/** The pin comes from the map step, which is not built yet; this task passes null. */
export interface DonorMapPin {
  latitude: number;
  longitude: number;
}

export interface DonorRegistrationPayload {
  donorType: DonorType;
  /** Only for establishments, and only when the input has text. The route rejects it for individuals. */
  businessName?: string;
  fullName: string;
  contactNumber: string;
  email: string;
  address: {
    streetLine1: string;
    barangay: string | undefined;
    city: string;
    latitude: number;
    longitude: number;
  };
  password: string;
  privacyConsent: true;
  termsConsent: true;
}

export type DonorFormValidation =
  | { ok: true; payload: DonorRegistrationPayload; proof: File }
  | { ok: false; errors: DonorRegistrationFormErrors };

const ALLOWED_PROOF_TYPES = new Set<string>(ALLOWED_IMAGE_TYPES);

/** A missing field behaves like an empty one, so the schema's own message shows instead of a type error. */
function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** The proof is checked here as well as on the server, so a bad file never leaves the browser. */
function readProof(formData: FormData): File | undefined {
  const value = formData.get("proof");
  if (!(value instanceof File)) return undefined;
  if (value.size === 0 || value.size > MAX_SIGNUP_PROOF_BYTES) return undefined;
  if (!ALLOWED_PROOF_TYPES.has(value.type)) return undefined;
  return value;
}

/** Turns a schema issue path into the field that shows it; anything the form cannot place goes to "form". */
function mapFieldKey(path: readonly PropertyKey[]): DonorRegistrationFieldKey {
  const [head, second] = path;
  if (head === "address") {
    if (second === "streetLine1" || second === "barangay" || second === "city") return second;
    if (second === "latitude" || second === "longitude") return "mapPin";
    return "form";
  }
  switch (head) {
    case "fullName":
    case "businessName":
    case "contactNumber":
    case "email":
    case "password":
    case "privacyConsent":
    case "termsConsent":
      return head;
    default:
      return "form";
  }
}

/**
 * Client-side validation with the same schema the route uses. Inputs stay uncontrolled:
 * the values are read here and never kept in React state.
 */
export function validateDonorForm(
  formData: FormData,
  pin: DonorMapPin | null,
): DonorFormValidation {
  const donorType = readText(formData, "donorType");
  const businessName = readText(formData, "businessName").trim();

  const parsed = donorRegistrationSchema.safeParse({
    donorType,
    // Individuals must not send the key at all. Establishments always send it, even empty, so the schema's own message shows.
    ...(donorType === "ESTABLISHMENT" ? { businessName } : {}),
    fullName: readText(formData, "fullName"),
    contactNumber: readText(formData, "contactNumber"),
    email: readText(formData, "email"),
    address: {
      streetLine1: readText(formData, "streetLine1"),
      barangay: readText(formData, "barangay"),
      city: readText(formData, "city"),
      ...(pin === null ? {} : { latitude: pin.latitude, longitude: pin.longitude }),
    },
    password: readText(formData, "password"),
    privacyConsent: formData.get("privacyConsent") === "true",
    termsConsent: formData.get("termsConsent") === "true",
  });

  const errors: DonorRegistrationFormErrors = {};
  // Set first so the fixed message wins over the schema's own text about the missing coordinates.
  if (pin === null) errors.mapPin = MAP_PIN_MESSAGE;

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = mapFieldKey(issue.path);
      // Only the first message per field, so a field never shows a list.
      if (errors[key] === undefined) errors[key] = issue.message;
    }
  }

  const proof = readProof(formData);
  if (proof === undefined) errors.proof = PROOF_MESSAGE;

  if (!parsed.success || pin === null || proof === undefined) return { ok: false, errors };

  return {
    ok: true,
    proof,
    payload: {
      donorType: parsed.data.donorType,
      ...(parsed.data.donorType === "ESTABLISHMENT"
        ? { businessName: parsed.data.businessName }
        : {}),
      fullName: parsed.data.fullName,
      contactNumber: parsed.data.contactNumber,
      email: parsed.data.email,
      address: {
        streetLine1: parsed.data.address.streetLine1,
        barangay: parsed.data.address.barangay,
        city: parsed.data.address.city,
        latitude: parsed.data.address.latitude,
        longitude: parsed.data.address.longitude,
      },
      password: parsed.data.password,
      privacyConsent: parsed.data.privacyConsent,
      termsConsent: parsed.data.termsConsent,
    },
  };
}

/** The multipart body the signup route reads. No other keys, and no Content-Type header at the call site. */
export function buildRegistrationFormData(
  payload: DonorRegistrationPayload,
  proof: File,
): FormData {
  const formData = new FormData();
  formData.append("donorType", payload.donorType);
  formData.append("fullName", payload.fullName);
  if (payload.businessName !== undefined) formData.append("businessName", payload.businessName);
  formData.append("contactNumber", payload.contactNumber);
  formData.append("email", payload.email);
  formData.append("address", JSON.stringify(payload.address));
  formData.append("password", payload.password);
  formData.append("privacyConsent", "true");
  formData.append("termsConsent", "true");
  formData.append("proof", proof);
  return formData;
}

function readMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const message = (body as { message?: unknown }).message;
  return typeof message === "string" ? message : undefined;
}

function readFieldErrors(body: unknown): Record<string, string[]> {
  if (typeof body !== "object" || body === null) return {};
  const details = (body as { details?: unknown }).details;
  if (typeof details !== "object" || details === null) return {};
  const fieldErrors = (details as { fieldErrors?: unknown }).fieldErrors;
  if (typeof fieldErrors !== "object" || fieldErrors === null) return {};

  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(fieldErrors)) {
    if (!Array.isArray(value)) continue;
    const list: unknown[] = value;
    const messages = list.filter((item): item is string => typeof item === "string" && item.trim() !== "");
    if (messages.length > 0) out[key] = messages;
  }
  return out;
}

/** The flat errors that belong to no field (z.flattenError formErrors), kept only when they are readable. */
function readFormErrors(body: unknown): string[] {
  if (typeof body !== "object" || body === null) return [];
  const details = (body as { details?: unknown }).details;
  if (typeof details !== "object" || details === null) return [];
  const formErrors = (details as { formErrors?: unknown }).formErrors;
  if (!Array.isArray(formErrors)) return [];
  return formErrors.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

/** Server field names the form can show; nested address keys ("address.city") and anything else go above the form. */
function mapServerKey(key: string): DonorRegistrationFieldKey {
  switch (key) {
    case "fullName":
    case "businessName":
    case "contactNumber":
    case "email":
    case "password":
    case "privacyConsent":
    case "termsConsent":
    case "proof":
      return key;
    case "streetLine1":
    case "barangay":
    case "city":
      return key;
    case "latitude":
    case "longitude":
    case "mapPin":
      return "mapPin";
    default:
      return "form";
  }
}

function hasText(errors: DonorRegistrationFormErrors, key: DonorRegistrationFieldKey): boolean {
  return typeof errors[key] === "string" && errors[key].trim() !== "";
}

export function interpretDonorRegistrationResponse(
  status: number,
  body: unknown,
  retryAfter?: string | null,
): DonorResponseOutcome {
  if (status === 201) return { kind: "success" };
  if (status === 409) return { kind: "email_taken" };
  if (status === 429) return { kind: "rate_limited", message: rateLimitMessage(retryAfterMinutes(retryAfter)) };
  if (status !== 400) return { kind: "failed" };

  const message = readMessage(body);
  if (message === PROOF_MESSAGE) return { kind: "invalid", errors: { proof: PROOF_MESSAGE } };

  const errors: DonorRegistrationFormErrors = {};
  for (const [key, messages] of Object.entries(readFieldErrors(body))) {
    const first = messages[0];
    if (typeof first !== "string" || first.trim() === "") continue;
    const target = mapServerKey(key);
    if (!hasText(errors, target)) errors[target] = first;
  }
  const formErrors = readFormErrors(body);
  if (formErrors.length > 0) errors.form = formErrors.join(" ");
  if (Object.keys(errors).length > 0) return { kind: "invalid", errors };

  return { kind: "failed" };
}
