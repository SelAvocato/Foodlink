import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_IMAGE_BYTES } from "@/contracts/image";
import { donorRegistrationSchema } from "@/contracts/registration";
import { safeErrorSummary } from "@/lib/safe-error";
import { rateLimitKey } from "@/server/auth/client-ip";
import { checkRateLimit, retryMessage, SIGNUP_RATE_LIMIT } from "@/server/rate-limit/rate-limit";
import type { RateLimitResult } from "@/server/rate-limit/rate-limit";
import { prismaRateLimitStore } from "@/server/rate-limit/prisma-rate-limit-store";
import { registerDonor } from "@/server/registration/register-donor";
import { prismaRegistrationStore } from "@/server/registration/prisma-registration-store";
import { createServerStorage } from "@/server/storage";

export const runtime = "nodejs";

// Vercel rejects request bodies over 4.5 MB before this code runs, so signup proofs are limited to 4 MB.
const MAX_PROOF_BYTES = Math.min(MAX_IMAGE_BYTES, 4 * 1024 * 1024);
const PROOF_MESSAGE = "Proof must be a JPEG, PNG, or WebP image up to 4 MB.";

function invalidRequest(message: string, details?: unknown) {
    return NextResponse.json({ error: "INVALID_REQUEST", message, details }, { status: 400 });
}

export async function POST(request: Request) {
    let form: FormData;
    try {
        form = await request.formData();
    } catch {
        return invalidRequest("Send the registration as multipart form data.");
    }

    const proof = form.get("proof");
    const addressValue = form.get("address");

    if (!(proof instanceof File) || typeof addressValue !== "string") {
        return invalidRequest("Send an address JSON value and a proof image.");
    }
    if (proof.size === 0 || proof.size > MAX_PROOF_BYTES) {
        return invalidRequest(PROOF_MESSAGE);
    }

    let address: unknown;
    try {
        address = JSON.parse(addressValue);
    } catch {
        return invalidRequest("Address must be valid JSON.");
    }

    // Only send businessName when it has text. The schema rejects the key for individuals, even when it is empty.
    const businessName = form.get("businessName");
    const parsed = donorRegistrationSchema.safeParse({
        donorType: form.get("donorType"),
        ...(typeof businessName === "string" && businessName.trim() !== "" ? { businessName } : {}),
        fullName: form.get("fullName"),
        contactNumber: form.get("contactNumber"),
        email: form.get("email"),
        address,
        password: form.get("password"),
        privacyConsent: form.get("privacyConsent") === "true",
        termsConsent: form.get("termsConsent") === "true",
    });

    if (!parsed.success) {
        return invalidRequest("Some registration fields are invalid.", z.flattenError(parsed.error));
    }

    let rateLimit: RateLimitResult;
    try {
        rateLimit = await checkRateLimit(
            { store: prismaRateLimitStore },
            { ...SIGNUP_RATE_LIMIT, keyHash: rateLimitKey(request.headers) },
        );
    } catch (error) {
        console.error("Signup rate limit failure", safeErrorSummary(error));
        return NextResponse.json(
            { error: "INTERNAL_ERROR", message: "Could not submit the registration. Try again later." },
            { status: 500 },
        );
    }

    if (!rateLimit.ok) {
        return NextResponse.json(
            { error: "RATE_LIMITED", message: retryMessage(rateLimit.retryAfterSeconds) },
            { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
        );
    }

    const result = await registerDonor(
        { store: prismaRegistrationStore, storage: createServerStorage() },
        parsed.data,
        new Uint8Array(await proof.arrayBuffer()),
    );

    if (!result.ok) {
        if (result.error === "EMAIL_TAKEN") {
            return NextResponse.json({ error: result.error, message: "Email is already registered." }, { status: 409 });
        }
        return invalidRequest(PROOF_MESSAGE);
    }

    return NextResponse.json(
        { userId: result.userId, status: "PENDING", message: "Registration submitted for review." },
        { status: 201 },
    );
}



