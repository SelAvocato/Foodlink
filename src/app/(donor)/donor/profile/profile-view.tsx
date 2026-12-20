"use client";

import { useEffect, useRef, useState } from "react";
import { LocationPicker } from "@/components/map/location-picker";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { PageSkeleton } from "@/components/shared/skeleton";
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

const LABEL = "text-sm font-medium text-foreground";

const FORM_FIELDS: { id: keyof ProfileForm; label: string; type?: string }[] = [
  { id: "contactNumber", label: "Contact number", type: "tel" },
  { id: "streetLine1", label: "Pickup address" },
  { id: "barangay", label: "Barangay" },
  { id: "city", label: "City" },
];

const FIELD_GRID =
  "grid w-full gap-6 sm:max-w-80 lg:max-w-none lg:grid-cols-[20rem_20rem] lg:gap-x-24";

/** The two ARIA attributes an input needs while its error line is shown. */
function ariaFor(id: string, error: string | undefined) {
  if (error === undefined) return {};
  return { "aria-invalid": true, "aria-describedby": `${id}-error` };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (message === undefined) return null;
  return (
    <p id={`${id}-error`} role="alert" className="text-sm text-danger">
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
        onChange={(event) => onChange(event.target.value)}
        {...ariaFor(id, error)}
      />
      <FieldError id={id} message={error} />
    </div>
  );
}

// Same bar style as DataTableSkeleton (bg-border), because the shared Skeleton's
// bg-muted/30 is barely visible on a white page.
function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`animate-pulse rounded-sm bg-border motion-reduce:animate-none ${className}`}
    />
  );
}

/** Same field grid as the real layout while the read is in flight. */
function ProfileSkeleton() {
  return (
    <PageSkeleton label="Loading your profile" className="flex flex-col gap-10">
      <div>
        <Skeleton className="h-7 w-48" />
        <Skeleton className="mt-2 h-5 w-64" />
        <Skeleton className="mt-4 h-7 w-24" />
      </div>
      <div className={FIELD_GRID}>
        {[0, 1, 2, 3, 4].map((slot) => (
          <div key={slot} className="flex flex-col gap-2">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-12 w-full sm:w-[14.5rem]" />
    </PageSkeleton>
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
  const sectionRef = useRef<HTMLElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (banner !== null && banner.tone === "error") {
      bannerRef.current?.scrollIntoView({ block: "center" });
    }
  }, [banner]);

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

  /** Moves the screen to the first field that failed validation, so the donor sees what went wrong. */
  function focusFirstInvalid() {
    window.requestAnimationFrame(() => {
      const field = sectionRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!field) return;
      field.scrollIntoView({ block: "center" });
      field.focus({ preventScroll: true });
    });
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
      focusFirstInvalid();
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
    <div className="text-foreground">
      <section className="-mx-[22px] -mt-[22px] bg-primary text-primary-foreground md:-mx-6 md:-mt-6">
        <div className="mx-auto w-full max-w-[75rem] px-[22px] py-8 md:px-6">
          <h1 className="text-balance text-display font-semibold">Your profile</h1>
          <p className="mt-1 text-pretty text-body text-primary-foreground/90">
            Keep your contact and pickup information up to date.
          </p>
        </div>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-10 pt-8">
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
              <div ref={bannerRef}>
                <FeedbackBanner tone={banner.tone} title={banner.title}>
                  {banner.message}
                </FeedbackBanner>
              </div>
            ) : null}

            <section ref={sectionRef} aria-labelledby="profile-heading" className="min-w-0">
              <h2 id="profile-heading" className="text-balance text-heading font-semibold">
                {headerTitle(load.profile)}
              </h2>
              <p className="mt-1 text-pretty text-body text-muted-foreground">
                {donorTypeLabel(load.profile.donorType)} · {load.profile.email}
              </p>
              <span className="mt-4 inline-flex h-7 items-center rounded-full bg-primary/10 px-3 text-sm font-medium text-primary">
                {statusBadge(load.profile.status)}
              </span>

              <div className={`${FIELD_GRID} mt-8`}>
                {FORM_FIELDS.map(({ id, label, type }) => (
                  <Field
                    key={id}
                    id={id}
                    label={label}
                    type={type}
                    value={form[id]}
                    disabled={saving}
                    error={errors[id]}
                    onChange={(value) => updateForm(id, value)}
                  />
                ))}
                <div className="flex flex-col gap-2">
                  <span id="pin-label" className={LABEL}>
                    Address map pin
                  </span>
                  <div
                    role="group"
                    aria-labelledby="pin-label"
                    className={`flex h-11 items-center rounded-sm border px-3 text-base text-foreground md:text-sm ${
                      errors.pin === undefined ? "border-input" : "border-danger ring-3 ring-danger/20"
                    }`}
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
                      className="h-full px-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {pin === null ? "Set pin" : "Change pin"}
                    </button>
                  </div>
                  <FieldError id="pin" message={errors.pin} />
                </div>
              </div>

              {mapOpen ? (
                <div className="mt-6 flex max-w-[46rem] flex-col gap-3">
                  <p className="text-sm text-muted-foreground">Tap or click the map to place the pin.</p>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={locating || saving}
                      onClick={locateMe}
                    >
                      {locating ? "Finding your location..." : "Use my current location"}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setMapOpen(false)}>
                      Close map
                    </Button>
                  </div>
                  {locationMessage !== null ? (
                    <p role="alert" className="text-sm text-danger">
                      {locationMessage}
                    </p>
                  ) : null}
                  <div className="overflow-hidden rounded-lg border border-input">
                    <LocationPicker value={pin} flyTo={flyTo} onPick={pickOnMap} />
                  </div>
                </div>
              ) : null}

              {errors.form !== undefined ? (
                <p role="alert" className="mt-6 text-sm text-danger">
                  {errors.form}
                </p>
              ) : null}

              <div className="mt-8 space-y-1 text-pretty text-body text-muted-foreground">
                <p>{proofLine(load.profile.proof)}</p>
                <p>Donor type is fixed after approval.</p>
                <p>Contact details are only shared with users involved in your donation.</p>
                <p>Proof documents remain private.</p>
              </div>

              <Button
                type="button"
                size="lg"
                className="mt-8 w-full sm:w-[14.5rem]"
                disabled={saveDisabled}
                onClick={() => void handleSave()}
              >
                Save changes
              </Button>
            </section>

            <section aria-labelledby="password-heading">
              <h2 id="password-heading" className="text-balance text-heading font-semibold">
                Password
              </h2>
              <p className="mt-1 text-pretty text-body text-muted-foreground">
                Change your password using a verified email reset.
              </p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled
                className="mt-4 w-full sm:w-[14.5rem]"
              >
                Reset password
              </Button>
            </section>
          </>
        ) : null}

        <SignOutButton className="w-full justify-center border border-border bg-card text-base font-semibold md:hidden" />
      </div>
    </div>
  );
}
