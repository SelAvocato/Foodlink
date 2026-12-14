import { parseDraftParam } from "./resume-logic";
import { DonateWizard } from "./donate-wizard";

export default async function DonatePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { draft } = await searchParams;
  // Static layer: the fixed donor label now lives in the wizard (donate-wizard.tsx).
  return (
    <div className="mx-auto max-w-6xl text-(--fl-ink)">
      <DonateWizard hasDraftParam={draft !== undefined} initialDraftId={parseDraftParam(draft)} />
    </div>
  );
}
