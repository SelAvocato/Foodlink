import { fraunces } from "@/lib/fonts";
import { TrackingScreen } from "./tracking-screen";

/** One donation's tracking screen; the report is loaded in the client. */
export default async function DonationTrackingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Next 16: params is a promise that must be awaited.
  const { id } = await params;
  return (
    <div className={fraunces.variable}>
      <TrackingScreen id={id} />
    </div>
  );
}
