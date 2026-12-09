import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashIp } from "@/server/auth/client-ip";
import { checkRateLimit } from "@/server/rate-limit/rate-limit";
import { registerVolunteer } from "@/server/registration/register-volunteer";
import { POST } from "./route";

vi.mock("@/lib/env.server", () => ({ getEnv: () => ({ AUTH_SECRET: "test-secret" }) }));
vi.mock("@/server/rate-limit/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/rate-limit/rate-limit")>();
  return { ...actual, checkRateLimit: vi.fn() };
});
vi.mock("@/server/rate-limit/prisma-rate-limit-store", () => ({ prismaRateLimitStore: {} }));
vi.mock("@/server/registration/register-volunteer", () => ({ registerVolunteer: vi.fn() }));
vi.mock("@/server/registration/prisma-registration-store", () => ({ prismaRegistrationStore: {} }));
vi.mock("@/server/storage", () => ({ createServerStorage: vi.fn(() => ({})) }));

const proofBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function proofFile(bytes: Uint8Array<ArrayBuffer> = proofBytes): File {
  return new File([bytes], "proof.jpg", { type: "image/jpeg" });
}

const addressJson = JSON.stringify({
  streetLine1: "123 Katipunan Ave",
  city: "Quezon City",
  latitude: 14.676,
  longitude: 121.0437,
});

function volunteerForm(overrides: Record<string, string | File | null> = {}): FormData {
  const fd = new FormData();
  fd.set("fullName", "Test Volunteer Person");
  fd.set("contactNumber", "09171234567");
  fd.set("email", "volunteer@example.com");
  fd.set("address", addressJson);
  fd.set("password", "Abcdef1!");
  fd.set("consent", "true");
  fd.set("proof", proofFile());
  for (const [key, value] of Object.entries(overrides)) {
    if (value === null) fd.delete(key);
    else fd.set(key, value);
  }
  return fd;
}

function post(fd: FormData, headers?: Record<string, string>): Promise<Response> {
  return POST(
    new Request("http://localhost/api/auth/register/volunteer", {
      method: "POST",
      body: fd,
      headers,
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(registerVolunteer).mockResolvedValue({ ok: true, userId: "user-test-id" });
  vi.mocked(checkRateLimit).mockResolvedValue({ ok: true });
});

describe("POST /api/auth/register/volunteer rate limit", () => {
  it("answers 429 with Retry-After and the retry message without calling the service", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({ ok: false, retryAfterSeconds: 120 });

    const res = await post(volunteerForm());

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(await res.json()).toEqual({
      error: "RATE_LIMITED",
      message: "Too many sign-up attempts. Try again in 2 minutes.",
    });
    expect(registerVolunteer).not.toHaveBeenCalled();
  });

  it("answers 500 with a safe log when the limiter throws", async () => {
    vi.mocked(checkRateLimit).mockRejectedValue(new Error("database down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const res = await post(volunteerForm(), { "x-forwarded-for": "198.51.100.7" });

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: "INTERNAL_ERROR",
        message: "Could not submit the registration. Try again later.",
      });
      expect(registerVolunteer).not.toHaveBeenCalled();
      expect(spy).toHaveBeenCalledTimes(1);
      const [label, summary] = spy.mock.calls[0] as [string, Record<string, unknown>];
      expect(label).toBe("Signup rate limit failure");
      expect(summary).toEqual({ errorName: "Error" });
      const serialized = JSON.stringify(spy.mock.calls);
      expect(serialized).not.toContain("198.51.100.7");
      expect(serialized).not.toContain("database down");
    } finally {
      spy.mockRestore();
    }
  });

  it("does not call the limiter for a missing proof or an invalid field", async () => {
    const noProof = await post(volunteerForm({ proof: null }));
    expect(noProof.status).toBe(400);

    const invalidConsent = await post(volunteerForm({ consent: "false" }));
    expect(invalidConsent.status).toBe(400);

    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(registerVolunteer).not.toHaveBeenCalled();
  });

  it("lets an allowed request reach the service and keep the 201 answer", async () => {
    const res = await post(volunteerForm());

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      userId: "user-test-id",
      status: "PENDING",
      message: "Registration submitted for review.",
    });
    expect(checkRateLimit).toHaveBeenCalledTimes(1);
    expect(registerVolunteer).toHaveBeenCalledTimes(1);

    const [deps, args] = vi.mocked(checkRateLimit).mock.calls[0];
    expect(deps.store).toBeDefined();
    expect(args).toMatchObject({ bucket: "signup", limit: 3, windowSeconds: 900 });
  });

  it("passes the key derived from the first x-forwarded-for entry", async () => {
    await post(volunteerForm(), { "x-forwarded-for": "198.51.100.7, 10.0.0.1" });

    const [, args] = vi.mocked(checkRateLimit).mock.calls[0];
    expect(args.keyHash).toBe(hashIp("198.51.100.7"));
    expect(args.keyHash).not.toBe(hashIp("10.0.0.1"));
    expect(args.keyHash).toHaveLength(16);
  });
});
