import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  SUBSCRIPTION_TIERS,
  type PlanTier,
  type SubscriptionPlan,
} from "@/lib/plan";
import { SubscriptionPlans } from "./SubscriptionPlans";

const PLAN_LABELS: Record<PlanTier["name"], string> = {
  free: "Free",
  single: "Single Scan",
  pack: "5-Scan Pack",
};

export function BillingSection({
  planName,
  subscriptionPlan = null,
  scanCredits,
}: {
  planName: PlanTier["name"];
  /** Active subscription plan, if any. Takes priority over the credit-pack name. */
  subscriptionPlan?: SubscriptionPlan | null;
  scanCredits: number;
}) {
  return (
    <div
      id="billing"
      className="scroll-mt-20 rounded-xl border border-border bg-card p-6 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-foreground">Billing</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Your current plan and scan credits.
      </p>

      <div className="mt-4 flex items-center justify-between rounded-lg bg-secondary/60 px-4 py-3">
        <div>
          <p className="text-sm font-medium text-foreground">
            {subscriptionPlan
              ? SUBSCRIPTION_TIERS[subscriptionPlan].label
              : PLAN_LABELS[planName]}{" "}
            plan
          </p>
          <p className="text-xs text-muted-foreground">
            {scanCredits} scan{scanCredits === 1 ? "" : "s"} remaining
          </p>
        </div>
        <Button render={<Link href="/dashboard" />} variant="outline" size="sm">
          {planName === "free" && !subscriptionPlan
            ? "Get more scans"
            : "Manage credits"}
        </Button>
      </div>

      <SubscriptionPlans />
    </div>
  );
}
