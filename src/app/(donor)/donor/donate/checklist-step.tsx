"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { FormField, PageSkeleton, Skeleton } from "@/components/shared";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ChecklistHelpDialog } from "./checklist-help-dialog";
import { DateTimeField } from "./date-time-field";
import { errorCodeFrom } from "./photo-step-logic";
import {
  allergenDraftBody,
  allergenLabel,
  allergenOtherMessage,
  OTHER_ALLERGEN_CODE,
  buildChecklistBody,
  deriveInitialForm,
  missingMessages,
  messageForChecklistError,
  parseChecklistLoad,
  parseSaveResponse,
  shelfLifeMessage,
  showsStorageFields,
  storageOtherMessage,
  storageTemperatureRequired,
  toggleAllergen,
  toggleNone,
  type AllergenOption,
  type ChecklistForm,
  type ChecklistLoad,
} from "./checklist-logic";
import { STORAGE_OTHER_TEXT_MAX } from "@/lib/storage-condition";
import { ALLERGEN_OTHER_TEXT_MAX } from "@/lib/other-text";
import { WizardProgress } from "./wizard-progress";

const STORAGE_CONDITIONS = [
  { value: "ROOM_TEMPERATURE", label: "Room temperature" },
  { value: "HOT_HELD", label: "Hot held" },
  { value: "REFRIGERATED", label: "Refrigerated" },
  { value: "FROZEN", label: "Frozen" },
  { value: "OTHER", label: "Other" },
];

type ChecklistStepProps = {
  categoryName: string;
  /** The category code, for the five-month shelf-life rule (sealed food and beverages). */
  categoryCode: string;
  requiresPreparedTime: boolean;
  requiresStorageInfo: boolean;
  donationId: string;
  /** The allergens the resumed draft already has; a fresh pass starts with none. */
  initialAllergenCodes: string[];
  /** The typed Other allergen description the resumed draft already has. */
  initialAllergenOtherText: string;
  allergens: AllergenOption[];
  /** Opens the details step; only a complete save calls it, with the allergens it just sent. */
  onComplete: (allergenCodes: string[], allergenOtherText: string) => void;
};

type SaveOutcome =
  | { kind: "incomplete"; missing: string[] }
  | { kind: "error"; message: string };

const checkboxClass = "size-4 shrink-0 accent-(--fl-primary)";

/** The form's shape while the saved checklist loads; the header and progress stay in place. */
function ChecklistSkeleton() {
  return (
    <PageSkeleton label="Loading your checklist" className="mt-8">
      <div aria-hidden="true" className="grid gap-6 sm:grid-cols-2">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-36 rounded-md bg-border" />
            <Skeleton className="h-11 w-full rounded-lg bg-border" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-5 w-40 rounded-md bg-border" />
        <Skeleton className="h-11 w-full rounded-lg bg-border" />
        <Skeleton className="h-11 w-2/3 rounded-lg bg-border" />
      </div>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-5 w-32 rounded-md bg-border" />
        <Skeleton className="h-14 w-full rounded-lg bg-border" />
        <Skeleton className="h-14 w-full rounded-lg bg-border" />
      </div>
    </PageSkeleton>
  );
}

export function ChecklistStep({
  categoryCode,
  requiresPreparedTime,
  requiresStorageInfo,
  donationId,
  initialAllergenCodes,
  initialAllergenOtherText,
  allergens,
  onComplete,
}: ChecklistStepProps) {
  const [form, setForm] = useState<ChecklistForm>(() =>
    deriveInitialForm({ checklist: null,
      allergenCodes: initialAllergenCodes,
      allergenOtherText: initialAllergenOtherText,
    }),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  const [saved, setSaved] = useState(false);
  // The shelf-life refusal sits under the field it is about, not in the banner.
  const [consumeByError, setConsumeByError] = useState<string | null>(null);
  // The Other description refusal sits under its own field.
  const [storageOtherError, setStorageOtherError] = useState<string | null>(null);
  // The Other allergen description refusal sits under its own field.
  const [allergenOtherError, setAllergenOtherError] = useState<string | null>(null);
  const flags = { requiresPreparedTime, requiresStorageInfo, categoryCode };
  const showsStorage = showsStorageFields(flags);
  const temperatureLabel = !showsStorage
    ? "Temperature °C"
    : storageTemperatureRequired(flags)
      ? "Temperature °C (cooked meals)"
      : "Temperature °C (optional)";
  // Bumped when a load starts over: an answer that began earlier is stale.
  const loadRunRef = useRef(0);
  const formRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  const fetchChecklist = useCallback(async (): Promise<ChecklistLoad> => {
    try {
      const response = await fetch(`/api/donor/drafts/${donationId}/checklist`);
      if (!response.ok) return { ok: false };
      const body: unknown = await response.json();
      return parseChecklistLoad(body);
    } catch {
      return { ok: false };
    }
  }, [donationId]);

  const applyChecklistLoad = useCallback(
    (result: ChecklistLoad) => {
      if (!result.ok) {
        setLoadError(true);
        setLoading(false);
        return;
      }
      setForm(
        deriveInitialForm({ checklist: result.checklist,
          allergenCodes: initialAllergenCodes,
          allergenOtherText: initialAllergenOtherText,
        }),
      );
      setLoadError(false);
      setLoading(false);
    },
    [initialAllergenCodes, initialAllergenOtherText],
  );

  // Fetching and applying stay separate so the effect never calls setState
  // synchronously (react-hooks/set-state-in-effect); everything lands in .then.
  const launchLoad = useCallback(() => {
    loadRunRef.current += 1;
    const run = loadRunRef.current;
    void fetchChecklist().then((result) => {
      if (loadRunRef.current === run) applyChecklistLoad(result);
    });
  }, [fetchChecklist, applyChecklistLoad]);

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
    launchLoad();
  }

  /** A refused save moves the screen to the first invalid field, so the donor sees what to fix. */
  function focusFirstInvalid() {
    window.requestAnimationFrame(() => {
      const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!field) return;
      field.scrollIntoView({ block: "center" });
      field.focus({ preventScroll: true });
    });
  }

  // A save result (not complete, or failed) appears below the form: bring it into view.
  useEffect(() => {
    if (outcome !== null) {
      bannerRef.current?.scrollIntoView({ block: "center" });
    }
  }, [outcome]);

  /** Save order: the allergens first, then the checklist. A retry repeats both. */
  async function handleContinue() {
    if (saving) return;
    // Checked first: a refused checklist must not even patch the allergens.
    const shelfLife = shelfLifeMessage(form, categoryCode, new Date());
    const storageOther = storageOtherMessage(form, flags);
    const allergenOther = allergenOtherMessage(form);
    setConsumeByError(shelfLife);
    setStorageOtherError(storageOther);
    setAllergenOtherError(allergenOther);
    if (shelfLife !== null || storageOther !== null || allergenOther !== null) {
      focusFirstInvalid();
      return;
    }
    // Captured before the first await: what the PATCH sends is what the wizard keeps.
    const draftBody = allergenDraftBody(form);
    const allergenCodes = draftBody.allergenCodes;
    setSaving(true);
    setOutcome(null);
    try {
      const patched = await fetch(`/api/donor/drafts/${donationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draftBody),
      });
      if (!patched.ok) {
        setSaved(false);
        setOutcome({
          kind: "error",
          message: messageForChecklistError(
            errorCodeFrom(await patched.json().catch(() => null)),
          ),
        });
        return;
      }

      const stored = await fetch(`/api/donor/drafts/${donationId}/checklist`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          buildChecklistBody(form, flags),
        ),
      });
      if (!stored.ok) {
        setSaved(false);
        setOutcome({
          kind: "error",
          message: messageForChecklistError(errorCodeFrom(await stored.json().catch(() => null))),
        });
        return;
      }

      const parsed = parseSaveResponse(await stored.json().catch(() => null));
      if (parsed === null) {
        setSaved(false);
        setOutcome({ kind: "error", message: messageForChecklistError(undefined) });
        return;
      }
      setSaved(true);
      // The details step is the next one; only a complete checklist opens it.
      if (parsed.complete) {
        onComplete(allergenCodes, draftBody.allergenOtherText ?? "");
        return;
      }
      setOutcome({ kind: "incomplete", missing: parsed.missing });
    } catch {
      // Network failure: nothing about the allergen patch is reported, a retry repeats it.
      setSaved(false);
      setOutcome({ kind: "error", message: messageForChecklistError(undefined) });
    } finally {
      setSaving(false);
    }
  }

  /** An edit makes any earlier save result stale, so its banner and footer go. */
  function updateForm(change: (current: ChecklistForm) => ChecklistForm) {
    setForm(change);
    setOutcome(null);
    setSaved(false);
    setConsumeByError(null);
  }

  const fieldsDisabled = loading || loadError || saving;

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 id="checklist-heading" className="text-title font-semibold text-(--fl-ink) sm:text-display">
          Confirm food safety
        </h1>
        <p className="mt-2 max-w-2xl text-body-lg text-(--fl-muted)">
          These answers help the volunteer collect your food safely. Complete every relevant item.
        </p>
      </header>

      <div className="my-2">
        <WizardProgress currentStep={2} />
      </div>

      <div>
        <section aria-labelledby="checklist-heading" className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-body font-medium text-(--fl-ink)">Photo screening</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-success px-3 py-1 text-body font-semibold text-primary">
              <Check aria-hidden="true" className="size-4" />
              Pass
            </span>
            <div className="sm:ml-auto">
              <ChecklistHelpDialog />
            </div>
          </div>

          {loading ? (
            <ChecklistSkeleton />
          ) : loadError ? (
            <FeedbackBanner
              tone="error"
              title="Could not load your checklist"
              action={{ label: "Try again", onClick: retryLoad }}
              className="mt-8"
            >
              Check your connection, then try again.
            </FeedbackBanner>
          ) : (
            <>
              <div ref={formRef} className="mt-8 grid gap-10 lg:mx-auto lg:w-fit lg:grid-cols-[20rem_20rem] lg:gap-x-24">
                <fieldset className="min-w-0 lg:col-span-2">
                  <legend className="text-heading font-semibold text-(--fl-ink)">
                    Time and storage
                  </legend>
                  <div className="mt-4 grid max-w-80 gap-6 lg:max-w-none lg:grid-cols-[20rem_20rem] lg:gap-x-24">
                    {requiresPreparedTime ? (
                      <FormField
                        label="Time prepared (cooked meals & bakery)"
                        size="lg"
                      >
                        {(props) => (
                          <DateTimeField
                            {...props}
                            value={form.preparedAt}
                            disabled={fieldsDisabled}
                            onValueChange={(value) =>
                              updateForm((current) => ({
                                ...current,
                                preparedAt: value,
                              }))
                            }
                          />
                        )}
                      </FormField>
                    ) : null}

                    <FormField
                      label="Consume-by / expiry"
                      error={consumeByError ?? undefined}
                      size="lg"
                    >
                      {(props) => (
                        <DateTimeField
                          {...props}
                          value={form.consumeByAt}
                          disabled={fieldsDisabled}
                          onValueChange={(value) =>
                            updateForm((current) => ({
                              ...current,
                              consumeByAt: value,
                            }))
                          }
                        />
                      )}
                    </FormField>

                    {showsStorage ? (
                      <FormField label="Storage condition" size="lg">
                        {(props) => (
                          <Select
                            {...props}
                            className="md:text-sm"
                            value={form.storageCondition}
                            disabled={fieldsDisabled}
                            onChange={(event) =>
                              updateForm((current) => ({
                                ...current,
                                storageCondition: event.target.value,
                              }))
                            }
                          >
                            <option value="" disabled>
                              Choose a condition
                            </option>
                            {STORAGE_CONDITIONS.map((condition) => (
                              <option key={condition.value} value={condition.value}>
                                {condition.label}
                              </option>
                            ))}
                          </Select>
                        )}
                      </FormField>
                    ) : null}

                    {showsStorage ? (
                      <FormField
                        label={temperatureLabel}
                        size="lg"
                      >
                        {(props) => (
                          <Input
                            {...props}
                            type="number"
                            inputMode="decimal"
                            min={-50}
                            max={100}
                            step={0.1}
                            value={form.storageTemperature}
                            disabled={fieldsDisabled}
                            onChange={(event) =>
                              updateForm((current) => ({
                                ...current,
                                storageTemperature: event.target.value,
                              }))
                            }
                          />
                        )}
                      </FormField>
                    ) : null}

                    {showsStorage && form.storageCondition === "OTHER" ? (
                      <FormField
                        label="Describe the storage condition"
                        hint={`Up to ${STORAGE_OTHER_TEXT_MAX} characters`}
                        error={storageOtherError ?? undefined}
                        size="lg"
                      >
                        {(props) => (
                          <Input
                            {...props}
                            maxLength={STORAGE_OTHER_TEXT_MAX}
                            value={form.storageOtherText}
                            disabled={fieldsDisabled}
                            onChange={(event) => {
                              setStorageOtherError(null);
                              updateForm((current) => ({
                                ...current,
                                storageOtherText: event.target.value,
                              }));
                            }}
                          />
                        )}
                      </FormField>
                    ) : null}
                  </div>
                </fieldset>

                <fieldset
                  className="min-w-0 lg:col-span-2"
                  aria-describedby="allergen-hint"
                >
                  <legend className="text-heading font-semibold text-(--fl-ink)">
                    Allergens declared
                  </legend>
                  <p id="allergen-hint" className="mt-1 text-body text-(--fl-muted)">
                    Tick every allergen that applies, or choose None.
                  </p>
                  <div className="mt-4 grid items-start gap-y-1 sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-[20rem_20rem] lg:gap-x-24">
                    {/* None comes first and Other last, so ticking Other never moves a checkbox. */}
                    <label
                      htmlFor="allergen-none"
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg text-body-lg text-(--fl-ink)"
                    >
                      <input
                        id="allergen-none"
                        type="checkbox"
                        className={checkboxClass}
                        checked={form.noneSelected}
                        disabled={fieldsDisabled}
                        onChange={() => updateForm((current) => toggleNone(current))}
                      />
                      None
                    </label>
                    {[
                      ...allergens.filter((item) => item.code !== OTHER_ALLERGEN_CODE),
                      ...allergens.filter((item) => item.code === OTHER_ALLERGEN_CODE),
                    ].map((allergen) => (
                      <div key={allergen.code}>
                      <label
                        htmlFor={`allergen-${allergen.code}`}
                        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg text-body-lg text-(--fl-ink)"
                      >
                        <input
                          id={`allergen-${allergen.code}`}
                          type="checkbox"
                          className={checkboxClass}
                          checked={form.allergenCodes.includes(allergen.code)}
                          disabled={fieldsDisabled}
                          onChange={() =>
                            updateForm((current) => toggleAllergen(current, allergen.code))
                          }
                        />
                        {allergenLabel(allergen)}
                      </label>
                      {allergen.code === OTHER_ALLERGEN_CODE &&
                      form.allergenCodes.includes(OTHER_ALLERGEN_CODE) ? (
                        <div className="mb-2 mt-1 max-w-80">
                          <Input
                            aria-label="Describe the allergen"
                            aria-required="true"
                            aria-invalid={allergenOtherError !== null}
                            aria-describedby={
                              allergenOtherError !== null ? "allergen-other-error" : undefined
                            }
                            className={allergenOtherError !== null ? "border-danger" : undefined}
                            maxLength={ALLERGEN_OTHER_TEXT_MAX}
                            value={form.allergenOtherText}
                            disabled={fieldsDisabled}
                            onChange={(event) => {
                              setAllergenOtherError(null);
                              updateForm((current) => ({
                                ...current,
                                allergenOtherText: event.target.value,
                              }));
                            }}
                          />
                          {allergenOtherError !== null ? (
                            <p id="allergen-other-error" className="mt-1 text-body text-danger">
                              {allergenOtherError}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      </div>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="min-w-0 lg:col-span-2">
                  <legend className="text-heading font-semibold text-(--fl-ink)">
                    Final checks
                  </legend>
                  <p className="mt-1 text-body text-(--fl-muted)">
                    Both answers are required for every donation.
                  </p>
                  <div className="mt-3">
                    <label
                      htmlFor="packaging-intact"
                      className="flex min-h-14 cursor-pointer items-center gap-3 py-3 text-body-lg text-(--fl-ink)"
                    >
                      <input
                        id="packaging-intact"
                        aria-required="true"
                        type="checkbox"
                        className={checkboxClass}
                        checked={form.packagingIntact}
                        disabled={fieldsDisabled}
                        onChange={(event) =>
                          updateForm((current) => ({
                            ...current,
                            packagingIntact: event.target.checked,
                          }))
                        }
                      />
                      Packaging is intact and clean.
                    </label>
                    <label
                      htmlFor="not-plate-leftovers"
                      className="flex min-h-14 cursor-pointer items-center gap-3 py-3 text-body-lg text-(--fl-ink)"
                    >
                      <input
                        id="not-plate-leftovers"
                        aria-required="true"
                        type="checkbox"
                        className={checkboxClass}
                        checked={form.notCustomerPlateLeftovers}
                        disabled={fieldsDisabled}
                        onChange={(event) =>
                          updateForm((current) => ({
                            ...current,
                            notCustomerPlateLeftovers: event.target.checked,
                          }))
                        }
                      />
                      Food is not opened, partially eaten, or plate leftovers.
                    </label>
                  </div>
                </fieldset>
              </div>

              {outcome === null ? null : (
                <div ref={bannerRef}>
                  {outcome.kind === "incomplete" ? (
                    <FeedbackBanner tone="warning" title="Checklist not complete yet" className="mt-8">
                      <p>Update the answers above, then save again.</p>
                      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                        {missingMessages(outcome.missing).map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    </FeedbackBanner>
                  ) : (
                    <FeedbackBanner tone="error" title="Could not save the checklist" className="mt-8">
                      {outcome.message}
                    </FeedbackBanner>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {loading || loadError ? null : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <Button
            type="button"
            size="lg"
            className="w-full sm:w-[14.5rem]"
            disabled={fieldsDisabled}
            onClick={() => void handleContinue()}
          >
            {saving ? "Saving…" : "Save and continue"}
          </Button>
          <p role="status" className="flex items-center gap-2 text-body text-(--fl-muted)">
            {saved ? (
              <>
                <Check aria-hidden="true" className="size-4 text-primary" />
                <span className="font-medium text-primary">Draft saved</span>
              </>
            ) : (
              "Your draft saves after each step."
            )}
          </p>
        </div>
      )}
    </div>
  );
}
