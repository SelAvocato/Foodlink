import { createHash } from "node:crypto";
import { getEnv } from "@/lib/env.server";

/** Same extraction as login: first x-forwarded-for entry, then x-real-ip. */
export function clientIp(headers?: Headers) {
    return headers?.get("x-forwarded-for")?.split(",")[0]?.trim()
        ?? headers?.get("x-real-ip")
        ?? undefined;
}

/** Same hash as the login audit: sha256 of AUTH_SECRET plus the IP, first 16 hex characters. */
export function hashIp(ip: string | undefined) {
    if (!ip) return "unknown";
    return createHash("sha256")
        .update(`${getEnv().AUTH_SECRET}:${ip}`)
        .digest("hex")
        .slice(0, 16);
}

/**
 * The rate-limit key for a request. A missing or empty IP header shares one key,
 * so hashing the literal "unknown" keeps the key at the column width (16 chars).
 */
export function rateLimitKey(headers?: Headers) {
    return hashIp(clientIp(headers) || "unknown");
}
