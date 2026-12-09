import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  users: { findFirst: vi.fn() },
  user_credentials: { updateMany: vi.fn(), update: vi.fn() },
  audit_logs: { create: vi.fn() },
  $transaction: vi.fn(),
}));

const rateLimitStoreMock = vi.hoisted(() => ({ hit: vi.fn(), release: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ prisma: prismaMock }));
vi.mock("@/server/rate-limit/prisma-rate-limit-store", () => ({ prismaRateLimitStore: rateLimitStoreMock }));
vi.mock("@/lib/env.server", () => ({ getEnv: () => ({ AUTH_SECRET: "test-secret" }) }));
vi.mock("@node-rs/argon2", () => ({ verify: vi.fn() }));

import { verify } from "@node-rs/argon2";
import { LoginError, authenticateLogin, lockoutDurationSeconds } from "./login";

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

const windowStart = new Date("2026-12-08T10:00:00.000Z");

beforeEach(() => {
  rateLimitStoreMock.hit.mockReset();
  rateLimitStoreMock.release.mockReset();
  rateLimitStoreMock.hit.mockResolvedValue({ count: 1, windowStart, now: new Date(windowStart.getTime() + 60_000) });
  rateLimitStoreMock.release.mockResolvedValue(undefined);
});

describe("authenticateLogin database failure logging", () => {
  it("logs a safe error summary without the login email or raw error message", async () => {
    const email = "leak@example.test";
    const error = new Error(`select failed for ${email}`);
    prismaMock.users.findFirst.mockRejectedValue(error);
    prismaMock.audit_logs.create.mockResolvedValue({});
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(authenticateLogin({ email, password: "Password123!" })).rejects.toMatchObject({
      category: "database_error",
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const [label, payload] = spy.mock.calls[0] as [string, Record<string, unknown>];
    expect(label).toBe("Authentication database failure");
    expect(payload).toMatchObject({ errorName: "Error", category: "database_error" });
    expect(payload).not.toHaveProperty("error");
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain(email);
    expect(serialized).not.toContain("select failed");

    spy.mockRestore();
  });
});

describe("authenticateLogin account lockout", () => {
  it("throws account_locked with the locked-until timestamp for a locked account", async () => {
    const lockedUntil = new Date(Date.now() + 15 * 60_000);
    prismaMock.users.findFirst.mockResolvedValue({
      id: "user-1",
      email: "locked@example.test",
      full_name: "Locked User",
      role: "DONOR",
      status: "ACTIVE",
      user_credentials: {
        password_hash: "not-checked",
        failed_login_count: 5,
        locked_until: lockedUntil,
      },
    });
    prismaMock.audit_logs.create.mockResolvedValue({});

    await expect(
      authenticateLogin({ email: "locked@example.test", password: "Password123!" }),
    ).rejects.toMatchObject({
      category: "account_locked",
      message: `account_locked:${lockedUntil.toISOString()}`,
    });
  });

  it("throws account_locked on the 5th failed attempt and stores lockout", async () => {
    const now = new Date("2026-11-25T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(now);

    prismaMock.users.findFirst.mockResolvedValue({
      id: "user-1",
      email: "active@example.test",
      full_name: "Active User",
      role: "DONOR",
      status: "ACTIVE",
      user_credentials: {
        password_hash: "hashed-password",
        failed_login_count: 4,
        locked_until: null,
      },
    });
    vi.mocked(verify).mockResolvedValue(false);
    prismaMock.user_credentials.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.audit_logs.create.mockResolvedValue({});

    const expectedLockedUntil = new Date(now.getTime() + 30_000).toISOString();

    await expect(
      authenticateLogin({ email: "active@example.test", password: "wrong-password" }),
    ).rejects.toMatchObject({
      category: "account_locked",
      message: `account_locked:${expectedLockedUntil}`,
    });

    expect(prismaMock.user_credentials.updateMany).toHaveBeenCalledWith({
      where: {
        user_id: "user-1",
        failed_login_count: 4,
      },
      data: {
        failed_login_count: { increment: 1 },
        locked_until: new Date(expectedLockedUntil),
      },
    });
    expect(prismaMock.audit_logs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "AUTH_LOGIN_FAILURE",
          details: expect.objectContaining({ category: "account_locked" }),
        }),
      }),
    );
  });
});

describe("lockoutDurationSeconds ladder", () => {
  it("does not lock for attempts 1-4", () => {
    expect(lockoutDurationSeconds(1)).toBe(0);
    expect(lockoutDurationSeconds(4)).toBe(0);
  });

  it("scales up from 30 seconds to 60 minutes", () => {
    expect(lockoutDurationSeconds(5)).toBe(30);
    expect(lockoutDurationSeconds(6)).toBe(60);
    expect(lockoutDurationSeconds(7)).toBe(300);
    expect(lockoutDurationSeconds(8)).toBe(900);
    expect(lockoutDurationSeconds(9)).toBe(1800);
  });

  it("caps at 60 minutes from the 10th failure", () => {
    expect(lockoutDurationSeconds(10)).toBe(3600);
    expect(lockoutDurationSeconds(12)).toBe(3600);
  });
});

const activeUser = {
  id: "user-1",
  email: "donor@example.test",
  full_name: "Test Donor",
  role: "DONOR",
  status: "ACTIVE",
  user_credentials: { password_hash: "hash", failed_login_count: 0, locked_until: null },
};

describe("authenticateLogin rate limit", () => {
  it("blocks the 4th attempt before any lookup, password check or audit write", async () => {
    rateLimitStoreMock.hit.mockResolvedValueOnce({ count: 4, windowStart, now: new Date(windowStart.getTime() + 60_000) });

    const error = await authenticateLogin({ email: "donor@example.test", password: "Password123!" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(LoginError);
    expect((error as LoginError).category).toBe("rate_limited");
    expect((error as LoginError).message).toBe("rate_limited:840");
    expect(prismaMock.users.findFirst).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
    expect(prismaMock.audit_logs.create).not.toHaveBeenCalled();
    expect(rateLimitStoreMock.release).not.toHaveBeenCalled();
  });

  it("counts into the login bucket with a 16-character key and gives the exact window back on success", async () => {
    prismaMock.users.findFirst.mockResolvedValue(activeUser);
    vi.mocked(verify).mockResolvedValue(true);
    prismaMock.$transaction.mockResolvedValue([]);

    const user = await authenticateLogin({ email: "donor@example.test", password: "Password123!" });

    expect(user).toMatchObject({ id: "user-1", status: "ACTIVE" });
    expect(rateLimitStoreMock.hit).toHaveBeenCalledTimes(1);
    expect(rateLimitStoreMock.hit).toHaveBeenCalledWith("login", expect.stringMatching(/^[0-9a-f]{16}$/), 900);
    const keyHash = rateLimitStoreMock.hit.mock.calls[0][1];
    expect(rateLimitStoreMock.release).toHaveBeenCalledTimes(1);
    expect(rateLimitStoreMock.release).toHaveBeenCalledWith("login", keyHash, windowStart);
  });

  it("keeps the attempt counted when the password is wrong", async () => {
    prismaMock.users.findFirst.mockResolvedValue(activeUser);
    vi.mocked(verify).mockResolvedValue(false);
    prismaMock.user_credentials.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.audit_logs.create.mockResolvedValue({});

    await expect(authenticateLogin({ email: "donor@example.test", password: "wrong-password" })).rejects.toMatchObject({
      category: "invalid_password",
    });

    expect(rateLimitStoreMock.hit).toHaveBeenCalledTimes(1);
    expect(rateLimitStoreMock.release).not.toHaveBeenCalled();
  });

  it("refuses the login when the limiter itself fails", async () => {
    rateLimitStoreMock.hit.mockRejectedValue(new Error("db down"));
    prismaMock.audit_logs.create.mockResolvedValue({});
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(authenticateLogin({ email: "donor@example.test", password: "Password123!" })).rejects.toMatchObject({
      category: "database_error",
    });

    expect(prismaMock.users.findFirst).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("still signs in when giving the attempt back fails, and logs a safe summary", async () => {
    prismaMock.users.findFirst.mockResolvedValue(activeUser);
    vi.mocked(verify).mockResolvedValue(true);
    prismaMock.$transaction.mockResolvedValue([]);
    rateLimitStoreMock.release.mockRejectedValue(new Error("release failed for leak@example.test"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const user = await authenticateLogin({ email: "donor@example.test", password: "Password123!" });

    expect(user).toMatchObject({ id: "user-1" });
    expect(spy).toHaveBeenCalledTimes(1);
    const [label, payload] = spy.mock.calls[0] as [string, Record<string, unknown>];
    expect(label).toBe("Login rate limit release failed");
    expect(payload).toMatchObject({ category: "rate_limit_release_error" });
    expect(JSON.stringify(payload)).not.toContain("leak@example.test");
    spy.mockRestore();
  });
});
