"use client";

import { useEffect, useRef, useState } from "react";
import { LocationPicker } from "@/components/map/location-picker";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DonorProfile } from "@/contracts/donor-profile";
import { formatPin } from "@/lib/map-pin";
import {
  REQUEST_TIMEOUT_MS,
  buildForm,
  buildPin,
  buildUpdateBody,
  donorTypeLabel,
  headerTitle,
  isDirty,
  loadFailureBanner,
  parseProfileResponse,
  parseUpdateResponse,
  proofLine,
  saveFailureBanner,
  savedBanner,
  statusBadge,
  validateUpdateInput,
  type ProfileBanner,
  type ProfileErrors,
  type ProfileForm,
} from "./profile-logic";
import { useCurrentLocation } from "./use-current-location";

type LoadState =
  | { status: "loading" }
  | { status: "error"; failure: "session" | "error" }
  | { status: "ready"; profile: DonorProfile };

type LoadResult = { ok: true; profile: DonorProfile } | { ok: false; failure: "session" | "error" };

/** The profile, or the kind of failure (network, timeout, status, wrong shape). */
async function loadProfile(): Promise<LoadResult> {
  try {
    const response = await fetch("/api/donor/profile", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      const session = response.status === 401 || response.status === 403;
      return { ok: false, failure: session ? "session" : "error" };
    }
    const profile = parseProfileResponse((await response.json()) as unknown);
    return profile === null ? { ok: false, failure: "error" } : { ok: true, profile };
  } catch {
    return { ok: false, failure: "error" };
  }
}

const LABEL = "text-sm font-medium text-(--fl-ink)";
const FIELD = "h-[53px] rounded-sm text-base";

/** The two ARIA attributes an input needs while its error line is shown. */
function ariaFor(id: string, error: string | undefined) {
  if (error === undefined) return {};
  return { "aria-invalid": true, "aria-describedby": `${id}-error` };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (message === undefined) return null;
  return (
    <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type,
  disabled,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  disabled?: boolean;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className={LABEL}>
        {label}
      </Label>
      <Input
        id={id}
        type={type}
        value={value}
        disabled={disabled}
        className={FIELD}
        onChange={(event) => onChange(event.target.value)}
        {...ariaFor(id, error)}
      />
      <FieldError id={id} message={error} />
    </div>
  );
}

/** Fills the same cards and field boxes as the real layout while the read is in flight. */
// Same bar style as DataTableSkeleton (bg-border), because the shared Skeleton's
// bg-muted/30 is barely visible on the white card.
function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`animate-pulse rounded-sm bg-border motion-reduce:animate-none ${className}`}
    />
  );
}

function ProfileSkeleton() {
  return (
    <div className="grid gap-[27px] lg:grid-cols-[1fr_168px]">
      <SectionCard className="p-8">
        <div role="status" aria-busy="true">
          <span className="sr-only">Loading your profile…</span>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
          <Skeleton className="mt-7 h-8 w-40" />
          <div className="mt-11 grid gap-x-[27px] gap-y-9 md:grid-cols-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex flex-col gap-2">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-[53px] w-full" />
              </div>
            ))}
          </div>
          <Skeleton className="mt-[52px] h-5 w-64" />
          <Skeleton className="mt-1 h-5 w-72" />
          <Skeleton className="mt-[52px] h-12 w-[232px]" />
          <Skeleton className="mt-14 h-7 w-32" />
          <Skeleton className="mt-3 h-5 w-2/3" />
          <Skeleton className="mt-9 h-12 w-[232px]" />
        </div>
      </SectionCard>
      <SectionCard tone="success" className="p-5">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="mt-9 h-5 w-full" />
        <Skeleton className="mt-5 h-5 w-full" />
      </SectionCard>
    </div>
  );
}

export function ProfileView() {
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [banner, setBanner] = useState<ProfileBanner | null>(null);
  const [saving, setSaving] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  // Read by the save handler, where the setSaving update has not happened yet.
  const savingRef = useRef(false);
  const { pin, setPin, flyTo, locating, locationMessage, pickOnMap, locateMe } =
    useCurrentLocation({ blocked: saving, onUserPin: () => setBanner(null) });

  useEffect(() => {
    let active = true;
    void loadProfile().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setLoad({ status: "error", failure: result.failure });
        setForm(null);
        return;
      }
      setLoad({ status: "ready", profile: result.profile });
      setForm(buildForm(result.profile));
      setPin(buildPin(result.profile));
      setErrors({});
      setBanner(null);
    });
    return () => {
      active = false;
    };
  }, [retry, setPin]);

  function retryLoad() {
    setLoad({ status: "loading" });
    setBanner(null);
    setErrors({});
    setRetry((value) => value + 1);
  }

  /** An edit makes any earlier save result stale, so its banner and that field's error go. */
  function updateForm(field: keyof ProfileForm, value: string) {
    setForm((current) => (current === null ? current : { ...current, [field]: value }));
    setErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setBanner(null);
  }

  async function handleSave() {
    if (savingRef.current) return;
    if (load.status !== "ready" || form === null || pin === null) return;

    // The body is built and checked before any request, so what is sent is what was validated.
    const body = buildUpdateBody({
      form,
      pin,
      streetLine2: load.profile.address.streetLine2,
    });
    const validation = validateUpdateInput(body);
    if (!validation.ok) {
      setErrors(validation.errors);
      setBanner(null);
      return;
    }

    setErrors({});
    setBanner(null);
    savingRef.current = true;
    setSaving(true);
    try {
      const response = await fetch("/api/donor/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        setBanner(saveFailureBanner(response.status));
        return;
      }

      const saved = parseUpdateResponse((await response.json()) as unknown);
      if (saved === null) {
        setBanner(saveFailureBanner(null));
        return;
      }

      setLoad({ status: "ready", profile: saved });
      setForm(buildForm(saved));
      setPin(buildPin(saved));
      setErrors({});
      setMapOpen(false);
      setBanner(savedBanner());
    } catch {
      setBanner(saveFailureBanner(null));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const dirty =
    load.status === "ready" && form !== null
      ? isDirty({ form, pin, profile: load.profile })
      : false;
  const saveDisabled =
    load.status !== "ready" || form === null || pin === null || saving || !dirty;
  const failed = load.status === "error" ? loadFailureBanner(load.failure) : null;

  return (
    <div className="[&>*+*]:mt-10">
      <PageHeader
        title="Your profile"
        description="Keep your contact and pickup information up to date."
      />

      {load.status === "loading" ? <ProfileSkeleton /> : null}

      {failed !== null ? (
        <FeedbackBanner
          tone="error"
          title={failed.title}
          action={
            load.status === "error" && load.failure === "error"
              ? { label: "Try again", onClick: retryLoad }
              : undefined
          }
        >
          {failed.message}
        </FeedbackBanner>
      ) : null}

      {load.status === "ready" && form !== null ? (
        <>
          {banner !== null ? (
            <FeedbackBanner tone={banner.tone} title={banner.title}>
              {banner.message}
            </FeedbackBanner>
          ) : null}

          <div className="grid gap-[27px] lg:grid-cols-[1fr_168px]">
            <SectionCard className="p-8">
              <h2 className="text-2xl font-semibold text-foreground">{headerTitle(load.profile)}</h2>
              <p className="mt-3 text-base text-muted-foreground">
                {donorTypeLabel(load.profile.donorType)} · {load.profile.email}
              </p>
              <span className="mt-7 inline-flex h-8 items-center rounded-sm bg-(--fl-success) px-3.5 text-sm font-medium text-(--fl-primary)">
                {statusBadge(load.profile.status)}
              </span>

              <div className="mt-11 grid gap-x-[27px] gap-y-9 md:grid-cols-2">
                <Field
                  id="contactNumber"
                  label="Contact number"
                  type="tel"
                  value={form.contactNumber}
                  disabled={saving}
                  error={errors.contactNumber}
                  onChange={(value) => updateForm("contactNumber", value)}
                />
                <Field
                  id="streetLine1"
                  label="Pickup address"
                  value={form.streetLine1}
                  disabled={saving}
                  error={errors.streetLine1}
                  onChange={(value) => updateForm("streetLine1", value)}
                />
                <Field
                  id="barangay"
                  label="Barangay"
                  value={form.barangay}
                  disabled={saving}
                  error={errors.barangay}
                  onChange={(value) => updateForm("barangay", value)}
                />
                <Field
                  id="city"
                  label="City"
                  value={form.city}
                  disabled={saving}
                  error={errors.city}
                  onChange={(value) => updateForm("city", value)}
                />
                <div className="flex flex-col gap-2">
                  <span id="pin-label" className={LABEL}>
                    Address map pin
                  </span>
                  <div
                    role="group"
                    aria-labelledby="pin-label"
                    className="flex h-[53px] items-center rounded-sm border border-input px-4 text-base text-foreground"
                    {...ariaFor("pin", errors.pin)}
                  >
                    <span>{pin === null ? "No pin set yet" : formatPin(pin)}</span>
                    <span aria-hidden="true" className="mx-2">
                      ·
                    </span>
                    <button
                      type="button"
                      aria-expanded={mapOpen}
                      onClick={() => setMapOpen((open) => !open)}
                      className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {pin === null ? "Set pin" : "Change pin"}
                    </button>
                  </div>
                  <FieldError id="pin" message={errors.pin} />
                </div>
                {mapOpen ? (
                  <div className="flex flex-col gap-3 md:col-span-2">
                    <p className="text-sm text-muted-foreground">Tap or click the map to place the pin.</p>
                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-sm"
                        disabled={locating || saving}
                        onClick={locateMe}
                      >
                        {locating ? "Finding your location..." : "Use my current location"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-sm"
                        onClick={() => setMapOpen(false)}
                      >
                        Close map
                      </Button>
                    </div>
                    {locationMessage !== null ? (
                      <p role="alert" className="text-sm text-destructive">
                        {locationMessage}
                      </p>
                    ) : null}
                    <div className="overflow-hidden rounded-lg border border-input">
                      <LocationPicker value={pin} flyTo={flyTo} onPick={pickOnMap} />
                    </div>
                  </div>
                ) : null}
              </div>

              {errors.form !== undefined ? (
                <p role="alert" className="mt-6 text-sm text-destructive">
                  {errors.form}
                </p>
              ) : null}

              <div className="mt-[52px] space-y-1 text-base text-muted-foreground">
                <p>{proofLine(load.profile.proof)}</p>
                <p>Donor type is fixed after approval.</p>
              </div>

              <Button
                type="button"
                size="lg"
                className="mt-[52px] w-[232px] rounded-sm text-base font-semibold"
                disabled={saveDisabled}
                onClick={() => void handleSave()}
              >
                Save changes
              </Button>

              <h2 className="mt-14 text-[22px] font-semibold text-foreground">Password</h2>
              <p className="mt-3 text-base text-muted-foreground">
                Change your password using a verified email reset.
              </p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled
                className="mt-9 w-[232px] rounded-sm text-base font-semibold text-(--fl-primary)"
              >
                Reset password
              </Button>
            </SectionCard>

            <SectionCard tone="success" className="p-5">
              <h2 className="text-xl font-semibold text-(--fl-primary)">Your data</h2>
              <p className="mt-9 text-sm leading-[21px] text-muted-foreground">
                Contact details are only shared with users involved in your donation.
              </p>
              <p className="mt-5 text-sm leading-[21px] text-muted-foreground">
                Proof documents remain private.
              </p>
            </SectionCard>
          </div>
        </>
      ) : null}

      <SignOutButton className="h-[53px] w-full justify-center rounded-sm border border-border bg-card text-base font-semibold md:hidden" />
    </div>
  );
}
