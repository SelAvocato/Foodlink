import { fraunces } from "@/lib/fonts";
import { OverviewView } from "./overview-view";

export default function DonorDashboardPage() {
  return (
    <div className={fraunces.variable}>
      <OverviewView />
    </div>
  );
}
