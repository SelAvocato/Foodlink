import "server-only";

import { verify } from "@node-rs/argon2";
import { z } from "zod";
import { safeErrorSummary } from "@/lib/safe-error";
import { prisma } from "@/server/db";
import { writeAuditLog } from "@/server/audit";
import { clientIp, hashIp, rateLimitKey } from "@/server/auth/client-ip";
import { prismaRateLimitStore } from "@/server/rate-limit/prisma-rate-limit-store";
import { LOGIN_RATE_LIMIT, reserveAttempt } from "@/server/rate-limit/rate-limit";

const loginSchema = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(128),
});

export const invalidLoginMessage = "Invalid username or password";

type LoginFailureCategory =
    | "invalid_input"
    | "user_not_found"
    | "missing_credentials"
    | "pending_account"
    | "rejected_account"
    | "suspended_account"
    | "invalid_password"
    | "account_locked"
    | "rate_limited"
    | "database_error";

async function logLoginFailure(
    category: LoginFailureCategory,
    ip: string | undefined,
    userId?: string,
) {
    await writeAuditLog({
        actorUserId: userId ?? null,
        action: "AUTH_LOGIN_FAILURE",
        targetType: "AUTH_LOGIN",
        targetId: userId ?? null,
        details: {
            category,
            ip_hash: hashIp(ip),
        },
    });
}

function inactiveAccountMessage(status: "PENDING" | "REJECTED" | "SUSPENDED") {
    return `${status[0]}${status.slice(1).toLowerCase()} account`;
}

export class LoginError extends Error {
    constructor(
        public readonly category: LoginFailureCategory,
        message = invalidLoginMessage,
    ) {
        super(message);
        this.name = "LoginError";
    }
}

/** Progressive, non-permanent lockout ladder (team decision): 1-4 free, then 30s/1m/5m/15m/30m/60m. Zero = do not lock. */
export function lockoutDurationSeconds(failedAttempt: number) {
    if (failedAttempt < 5) return 0;
    if (failedAttempt >= 10) return 3600;
    if (failedAttempt === 9) return 1800;
    if (failedAttempt === 8) return 900;
    if (failedAttempt === 7) return 300;
    if (failedAttempt === 6) return 60;
    return 30;
}

export type AuthenticatedUser = {
    id: string;
    email: string;
    name: string;
    role: "DONOR" | "VOLUNTEER" | "ADMIN";
    status: "ACTIVE";
};

export async function authenticateLogin(
    input: unknown,
    headers?: Headers,
): Promise<AuthenticatedUser | null> {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) {
        throw new LoginError("invalid_input");
    }

    const { email, password } = parsed.data;

    try {
        const reservation = await reserveAttempt(
            { store: prismaRateLimitStore },
            { ...LOGIN_RATE_LIMIT, keyHash: rateLimitKey(headers) },
        );
        if (!reservation.ok) {
            throw new LoginError("rate_limited", `rate_limited:${reservation.retryAfterSeconds}`);
        }

        const user = await prisma.users.findFirst({
            where: { email, deleted_at: null },
            select: {
                id: true,
                email: true,
                full_name: true,
                role: true,
                status: true,
                user_credentials: {
                    select: {
                        password_hash: true,
                        failed_login_count: true,
                        locked_until: true,
                    },
                },
            },
        });

        if (!user?.user_credentials) {
            await logLoginFailure("user_not_found", clientIp(headers));
            throw new LoginError("user_not_found");
        }

        if (user.user_credentials.locked_until && user.user_credentials.locked_until > new Date()) {
            await logLoginFailure("account_locked", clientIp(headers), user.id);
            throw new LoginError("account_locked", `account_locked:${user.user_credentials.locked_until.toISOString()}`);
        }

        if (user.status !== "ACTIVE") {
            const category = `${user.status.toLowerCase()}_account` as
                | "pending_account"
                | "rejected_account"
                | "suspended_account";
            await logLoginFailure(category, clientIp(headers), user.id);
            throw new LoginError(category, inactiveAccountMessage(user.status));
        }

        const validPassword = await verify(user.user_credentials.password_hash, password);
        if (!validPassword) {
            const failedAttempt = user.user_credentials.failed_login_count + 1;
            const lockoutSeconds = lockoutDurationSeconds(failedAttempt);
            const lockedUntil = lockoutSeconds
                ? new Date(Date.now() + lockoutSeconds * 1_000)
                : null;
            const updated = await prisma.user_credentials.updateMany({
                where: {
                    user_id: user.id,
                    failed_login_count: user.user_credentials.failed_login_count,
                },
                data: {
                    failed_login_count: { increment: 1 },
                    locked_until: lockedUntil,
                },
            });

            if (updated.count !== 1) {
                throw new LoginError("database_error");
            }

            if (lockedUntil) {
                await logLoginFailure("account_locked", clientIp(headers), user.id);
                throw new LoginError("account_locked", `account_locked:${lockedUntil.toISOString()}`);
            }

            await logLoginFailure("invalid_password", clientIp(headers), user.id);
            throw new LoginError("invalid_password");
        }

        await prisma.$transaction([
            prisma.user_credentials.update({
                where: { user_id: user.id },
                data: {
                    last_login_at: new Date(),
                    failed_login_count: 0,
                    locked_until: null,
                },
            }),
            prisma.audit_logs.create({
                data: {
                    actor_user_id: user.id,
                    action: "AUTH_LOGIN_SUCCESS",
                    target_type: "AUTH_LOGIN",
                    target_id: user.id,
                    details: { ip_hash: hashIp(clientIp(headers)) },
                },
            })
        ]);

        try {
            await reservation.release();
        } catch (releaseError) {
            console.error("Login rate limit release failed", {
                ...safeErrorSummary(releaseError),
                category: "rate_limit_release_error",
            });
        }

        return {
            id: user.id,
            email: user.email,
            name: user.full_name,
            role: user.role,
            status: "ACTIVE",
        };
    } catch (error) {
        if (error instanceof LoginError) throw error;
        console.error("Authentication database failure", {
            ...safeErrorSummary(error),
            category: "database_error",
        });
        await logLoginFailure("database_error", clientIp(headers));
        throw new LoginError("database_error");
    }
}
