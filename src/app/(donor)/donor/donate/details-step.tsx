"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, MapPin } from "lucide-react";
import { LocationPicker, type FlyTarget, type MapPoint } from "@/components/map/location-picker";
import { FormField } from "@/components/shared";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { DateTimeField } from "./date-time-field";
import {
  formatPin,
  locationFailureMessage,
  LOCATION_UNSUPPORTED_MESSAGE,
  roundPin,
} from "@/lib/map-pin";
import { parseChecklistLoad } from "./checklist-logic";
import { errorCodeFrom } from "./photo-step-logic";
import {
  buildDraftPatch,
  buildPickupBody,
  deriveInitialDetails,
  EMPTY_CARRIED,
  initialDetailsForm,
  messageForDetailsError,
  parseDraftDetails,
  parseProfileAddress,
  parsePickupLoad,
  parseSaveResponse,
  validateDetails,
  type CarriedAddress,
  type ChecklistTimes,
  type DetailsErrors,
  type DetailsForm,
  type ProfileAddress,
} from "./details-logic";
import { WizardProgress } from "./wizard-progress";

type DetailsStepProps = {
  donationId: string;
  categoryName: string;
  donorLabel: string;
  /** Back returns to the checklist. */
  onBack: () => void;
  /** Called once the draft and the pickup are both saved; the step stays where it is. */
  onSaved: () => void;
};

type SaveOutcome = { kind: "success" } | { kind: "error"; message: string };

/** What one load answers: everything the form starts from, or nothing at all. */
type LoadedDetails = {
  form: DetailsForm;
  pin: MapPoint | null;
  carried: CarriedAddress;
  checklistTimes: ChecklistTimes;
};

/** The parsed JSON body, or null when the request or the answer itself failed. */
async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export function DetailsStep({
  donationId,
  categoryName,
  donorLabel,
  onBack,
  onSaved,
}: DetailsStepProps) {
  const [form, setForm] = useState<DetailsForm>(initialDetailsForm);
  const [pin, setPin] = useState<MapPoint | null>(null);
  const [carried, setCarried] = useState<CarriedAddress>(EMPTY_CARRIED);
  const [checklistTimes, setChecklistTimes] = useState<ChecklistTimes>({
    consumeByAt: null,
    preparedAt: null,
  });
  const [errors, setErrors] = useState<DetailsErrors>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  const [saved, setSaved] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  // Bumped on every manual map pick, so a slower geolocation answer cannot overwrite it.
  const pickVersion = useRef(0);
  // Read inside the map and geolocation callbacks, where the saving state is stale.
  const savingRef = useRef(false);
  const sectionRef = useRef<HTMLElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  // Bumped when a load starts over: an answer that began earlier is stale.
  const loadRunRef = useRef(0);

  // The profile is only worth asking for when there is no saved pickup to copy from.
  const loadDetails = useCallback(async (): Promise<LoadedDetails | null> => {
    try {
      const [draftsBody, pickupBody, checklistBody] = await Promise.all([
        fetchJson("/api/donor/drafts"),
        fetchJson(`/api/donor/drafts/${donationId}/pickup`),
        fetchJson(`/api/donor/drafts/${donationId}/checklist`),
      ]);
      if (draftsBody === null || pickupBody === null || checklistBody === null) return null;

      const draft = parseDraftDetails(draftsBody, donationId);
      const pickup = parsePickupLoad(pickupBody);
      const checklist = parseChecklistLoad(checklistBody);
      if (draft === null || !pickup.ok || !checklist.ok) return null;

      let profile: ProfileAddress | null = null;
      if (pickup.pickup === null) {
        const profileBody = await fetchJson("/api/donor/profile");
        if (profileBody === null) return null;
        profile = parseProfileAddress(profileBody);
        if (profile === null) return null;
      }

      const initial = deriveInitialDetails({ draft, pickup: pickup.pickup, profile });
      return {
        form: initial.form,
        pin: initial.pin,
        carried: initial.carried,
        checklistTimes: {
          consumeByAt: checklist.checklist?.consumeByAt ?? null,
          preparedAt: checklist.checklist?.preparedAt ?? null,
        },
      };
    } catch {
      return null;
    }
  }, [donationId]);

  const applyLoad = useCallback((result: LoadedDetails | null) => {
    if (result === null) {
      setLoadError(true);
      setLoading(false);
      return;
    }
    setForm(result.form);
    setPin(result.pin);
    setCarried(result.carried);
    setChecklistTimes(result.checklistTimes);
    setErrors({});
    setLoadError(false);
    setLoading(false);
  }, []);

  // Fetching and applying stay separate so the effect never calls setState
  // synchronously (react-hooks/set-state-in-effect); everything lands in .then.
  const launchLoad = useCallback(() => {
    loadRunRef.current += 1;
    const run = loadRunRef.current;
    void loadDetails().then((result) => {
      if (loadRunRef.current === run) applyLoad(result);
    });
  }, [loadDetails, applyLoad]);

  useEffect(() => {
    launchLoad();
    // An unmount (or a changed draft) makes every answer in flight stale.
    return () => {
      loadRunRef.current += 1;
    };
  }, [launchLoad]);

  function retryLoad() {
    setLoading(true);
    setLoadError(false);
    setOutcome(null);
    setSaved(false);
    launchLoad();
  }

  /** Save order: the draft first, then the whole pickup. A retry repeats both. */
  async function handleContinue() {
    if (saving || loading || loadError) return;

    const found = validateDetails(form, checklistTimes.consumeByAt, new Date());
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstInvalid();
      return;
    }

    // Both bodies are built before the first request, so what is sent is what was validated.
    const patch = buildDraftPatch(form);
    const pickup = buildPickupBody(form, carried, pin);
    if (pickup === null) {
      setOutcome({ kind: "error", message: messageForDetailsError(undefined) });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setOutcome(null);
    setSaved(false);
    try {
      const patched = await fetch(`/api/donor/drafts/${donationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!patched.ok) {
        setOutcome({
          kind: "error",
          message: messageForDetailsError(errorCodeFrom(await patched.json().catch(() => null))),
        });
        return;
      }

      const stored = await fetch(`/api/donor/drafts/${donationId}/pickup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pickup),
      });
      if (!stored.ok) {
        setOutcome({
          kind: "error",
          message: messageForDetailsError(errorCodeFrom(await stored.json().catch(() => null))),
        });
        return;
      }

      const parsed = parseSaveResponse(await stored.json().catch(() => null));
      if (parsed === null) {
        setOutcome({ kind: "error", message: messageForDetailsError(undefined) });
        return;
      }

      setSaved(true);
      setOutcome({ kind: "success" });
      onSaved();
    } catch {
      // Network failure: the draft may already be saved, so a retry repeats both.
      setOutcome({ kind: "error", message: messageForDetailsError(undefined) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  /** An edit makes any earlier save result stale, so its banner and footer go. */
  function updateForm(change: (current: DetailsForm) => DetailsForm) {
    setForm(change);
    setOutcome(null);
    setSaved(false);
  }

  function placePin(point: MapPoint) {
    // A pin that changes mid-save would leave "Draft saved" describing a pin the server never got.
    if (savingRef.current) return;
    // The column keeps 6 decimals (numeric(9,6)); round here so what is shown is what is saved.
    setPin(roundPin(point));
    setOutcome(null);
    setSaved(false);
  }

  function pickOnMap(point: MapPoint) {
    if (savingRef.current) return;
    pickVersion.current += 1;
    // A manual pick replaces any earlier "move the map" command, so reopening the picker starts at this pin.
    setFlyTo(null);
    placePin(point);
  }

  function locateMe() {
    if (locating) return;
    if (!("geolocation" in navigator)) {
      setLocationMessage(LOCATION_UNSUPPORTED_MESSAGE);
      return;
    }
    setLocating(true);
    setLocationMessage(null);
    const startedAt = pickVersion.current;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setLocating(false);
        // The donor picked a point on the map while this lookup was running; keep that pick.
        if (pickVersion.current !== startedAt) return;
        if (savingRef.current) return;
        placePin(point);
        setFlyTo({ ...point, id: Date.now() });
      },
      (failure) => {
        setLocating(false);
        if (pickVersion.current !== startedAt) return;
        setLocationMessage(locationFailureMessage(failure.code));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  const fieldsDisabled = loading || loadError || saving;

  /** Moves the screen to the first field that failed validation, so the donor sees what went wrong. */
  function focusFirstInvalid() {
    window.requestAnimationFrame(() => {
      const field = sectionRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!field) return;
      field.scrollIntoView({ block: "center" });
      field.focus({ preventScroll: true });
    });
  }

  useEffect(() => {
    if (outcome !== null && outcome.kind === "error") {
      bannerRef.current?.scrollIntoView({ block: "center" });
    }
  }, [outcome]);

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1
          id="details-heading"
          className="text-title font-semibold text-(--fl-ink) sm:text-display"
        >
          Tell us about the donation
        </h1>
        <p className="mt-2 max-w-2xl text-body-lg text-(--fl-muted)">
          Use whole portions and a pickup window before the consume-by time.
        </p>
      </header>

      <div className="my-2">
        <WizardProgress currentStep={3} />
      </div>

      <section ref={sectionRef} aria-labelledby="details-heading" className="min-w-0">
        {loadError ? (
          <FeedbackBanner
            tone="error"
            title="Could not load your details"
            action={{ label: "Try again", onClick: retryLoad }}
            className="mb-10"
          >
            Check your connection, then try again.
          </FeedbackBanner>
        ) : null}

        <div className="grid gap-10 lg:mx-auto lg:w-fit lg:grid-cols-[20rem_20rem] lg:gap-x-24">
          <h2 className="-mb-6 text-heading font-semibold text-(--fl-ink) lg:col-span-2">
            Food and pickup window
          </h2>
          <div className="flex max-w-80 flex-col gap-6">
            <FormField label="Food name" error={errors.foodName} size="lg">
              {(props) => (
                <Input
                  {...props}
                  type="text"
                  maxLength={160}
                  autoComplete="off"
                  value={form.foodName}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    updateForm((current) => ({ ...current, foodName: event.target.value }))
                  }
                />
              )}
            </FormField>

            <FormField label={`Category · ${donorLabel}`} size="lg">
              {(props) => <Input {...props} value={categoryName} disabled readOnly />}
            </FormField>

            <FormField label="Portions" error={errors.portions} size="lg">
              {(props) => (
                <Input
                  {...props}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={form.portions}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    updateForm((current) => ({ ...current, portions: event.target.value }))
                  }
                />
              )}
            </FormField>
          </div>

          <div className="flex max-w-80 flex-col gap-6">
            <FormField label="Pickup starts" error={errors.pickupStart} size="lg">
              {(props) => (
                <DateTimeField
                  {...props}
                  value={form.pickupStart}
                  disabled={fieldsDisabled}
                  onValueChange={(value) =>
                    updateForm((current) => ({ ...current, pickupStart: value }))
                  }
                />
              )}
            </FormField>

            <FormField
              label="Pickup ends"
              error={errors.pickupEnd}
              size="lg"
            >
              {(props) => (
                <DateTimeField
                  {...props}
                  value={form.pickupEnd}
                  disabled={fieldsDisabled}
                  onValueChange={(value) =>
                    updateForm((current) => ({ ...current, pickupEnd: value }))
                  }
                />
              )}
            </FormField>
          </div>

          <fieldset className="min-w-0 lg:col-span-2">
            <legend className="text-heading font-semibold text-(--fl-ink)">
              Pickup address
            </legend>
            <div className="mt-4 grid max-w-80 gap-6 lg:max-w-none lg:grid-cols-[20rem_20rem] lg:gap-x-24">
              <FormField label="Street address" error={errors.streetLine1} size="lg">
                {(props) => (
                  <Input
                    {...props}
                    type="text"
                    maxLength={200}
                    value={form.streetLine1}
                    disabled={fieldsDisabled}
                    onChange={(event) =>
                      updateForm((current) => ({ ...current, streetLine1: event.target.value }))
                    }
                  />
                )}
              </FormField>

              <FormField label="Barangay (optional)" size="lg">
                {(props) => (
                  <Input
                    {...props}
                    type="text"
                    maxLength={120}
                    value={form.barangay}
                    disabled={fieldsDisabled}
                    onChange={(event) =>
                      updateForm((current) => ({ ...current, barangay: event.target.value }))
                    }
                  />
                )}
              </FormField>

              <FormField label="City" error={errors.city} size="lg">
                {(props) => (
                  <Input
                    {...props}
                    type="text"
                    maxLength={120}
                    value={form.city}
                    disabled={fieldsDisabled}
                    onChange={(event) =>
                      updateForm((current) => ({ ...current, city: event.target.value }))
                    }
                  />
                )}
              </FormField>

              <FormField label="Pickup map pin (optional)" size="lg">
                {(props) => (
                  <div
                    className={cn(
                      "flex h-11 w-full items-center overflow-hidden rounded-sm border border-input bg-transparent transition-colors",
                      "focus-within:border-primary focus-within:ring-3 focus-within:ring-ring/50",
                      "has-disabled:cursor-not-allowed has-disabled:opacity-50",
                    )}
                  >
                    <div className="flex h-full min-w-0 flex-1 items-center gap-2 px-3">
                      <MapPin
                        aria-hidden="true"
                        className={cn("size-5 shrink-0", pin ? "text-primary" : "text-(--fl-muted)")}
                      />
                      <span
                        tabIndex={pin === null ? undefined : 0}
                        className={cn(
                          "min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-base tabular-nums outline-none md:text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                          pin ? "text-(--fl-muted)" : "text-muted-foreground",
                        )}
                      >
                        {pin === null ? "No pin set yet" : formatPin(pin)}
                      </span>
                    </div>
                    <span aria-hidden="true" className="h-5 w-px shrink-0 bg-input" />
                    <button
                      id={props.id}
                      type="button"
                      aria-expanded={mapOpen}
                      disabled={fieldsDisabled}
                      onClick={() => setMapOpen((open) => !open)}
                      className="h-full shrink-0 px-4 text-base font-medium text-primary outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:cursor-not-allowed md:text-sm"
                    >
                      {mapOpen ? "Close map" : pin === null ? "Set on map" : "Change pin"}
                    </button>
                  </div>
                )}
              </FormField>

              {mapOpen ? (
                <div className="flex flex-col gap-3 lg:col-span-2">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={locating || loading || saving}
                      onClick={locateMe}
                    >
                      {locating ? "Finding your location..." : "Use my current location"}
                    </Button>
                    <p className="text-body text-(--fl-muted)">
                      Tap or click the map to place the pin.
                    </p>
                  </div>
                  {locationMessage ? (
                    <p role="alert" className="text-body text-danger">
                      {locationMessage}
                    </p>
                  ) : null}
                  <div className="overflow-hidden rounded-lg border border-input">
                    <LocationPicker value={pin} flyTo={flyTo} onPick={pickOnMap} />
                  </div>
                </div>
              ) : null}
            </div>
          </fieldset>
        </div>

        {outcome === null || outcome.kind === "success" ? null : (
          <div ref={bannerRef}>
            <FeedbackBanner tone="error" title="Could not save the details" className="mt-10">
              {outcome.message}
            </FeedbackBanner>
          </div>
        )}
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
        <Button
          type="button"
          size="lg"
          className="w-full sm:w-[14.5rem]"
          disabled={fieldsDisabled}
          onClick={() => void handleContinue()}
        >
          Continue
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="w-full sm:w-[14.5rem]"
          disabled={saving}
          onClick={onBack}
        >
          Back
        </Button>
        <p role="status" className="flex items-center gap-2 text-body text-(--fl-muted)">
          {saved ? (
            <>
              <Check aria-hidden="true" className="size-4 text-primary" />
              <span className="font-medium text-primary">Draft saved</span>
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}
