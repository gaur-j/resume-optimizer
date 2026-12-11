/**
 * Free vs. paid gating lives here, in ONE place, so the API route and the
 * dashboard UI can never drift out of sync on what each tier unlocks.
 *
 * Tiers are driven by users.total_paid_scans — a lifetime counter of how
 * many scan credits a user has ever purchased (NOT their current balance).
 * That's deliberate: it rewards conversion rather than re-gating a customer
 * who already paid once and is now spending down free credits again.
 *
 *   total_paid_scans === 0   → Free tier      → 3 visible suggestions
 *   total_paid_scans 1-4     → Single plan    → 5 visible suggestions
 *   total_paid_scans >= 5    → Pack plan      → 8 visible suggestions
 *
 * These thresholds intentionally mirror the credit sizes sold in
 * BuyCreditsModal.tsx (1-credit "single" and 5-credit "pack" purchases).
 * If you ever change pricing tiers, update PLAN_TIERS below — nowhere else.
 */

export interface PlanTier {
  name: "free" | "single" | "pack";
  minTotalPaidScans: number;
  suggestionLimit: number;
}

// Ordered highest threshold first so `find()` below matches the best tier.
const PLAN_TIERS: PlanTier[] = [
  { name: "pack", minTotalPaidScans: 5, suggestionLimit: 8 },
  { name: "single", minTotalPaidScans: 1, suggestionLimit: 5 },
  { name: "free", minTotalPaidScans: 0, suggestionLimit: 3 },
];

export function isPaidUser(totalPaidScans: number | null | undefined): boolean {
  return (totalPaidScans ?? 0) > 0;
}

/**
 * How many AI-rewritten bullet suggestions this user is allowed to see,
 * based on their lifetime purchase history. Used server-side to truncate
 * the array before it ever reaches the client.
 *
 * isActiveSubscriber short-circuits to the top tier regardless of
 * totalPaidScans - an active Base/Pro subscriber (see isSubscriber()
 * below) is guaranteed at least what the best one-time-purchase tier
 * gets. This is additive: totalPaidScans keeps its exact original
 * meaning (lifetime one-time purchases only) and nothing about the
 * one-time-purchase tiers changes for someone who never subscribes.
 */
export function getSuggestionLimit(
  totalPaidScans: number | null | undefined,
  isActiveSubscriber = false,
  subscriptionPlan?: string | null
): number {
  if (isActiveSubscriber) {
    const tier = getSubscriptionTier(subscriptionPlan);
    // Unknown plan on an active subscriber: never less than the "pack" tier.
    return tier ? tier.suggestionLimit : PLAN_TIERS[0].suggestionLimit;
  }

  const total = totalPaidScans ?? 0;
  // PLAN_TIERS always has a `free` fallback at minTotalPaidScans: 0, so
  // this will always match — the `?? 3` below is just a type-safety net.
  const tier = PLAN_TIERS.find((t) => total >= t.minTotalPaidScans);
  return tier?.suggestionLimit ?? 3;
}

export function getPlanName(
  totalPaidScans: number | null | undefined,
  isActiveSubscriber = false
): PlanTier["name"] {
  if (isActiveSubscriber) {
    return PLAN_TIERS[0].name;
  }

  const total = totalPaidScans ?? 0;
  const tier = PLAN_TIERS.find((t) => total >= t.minTotalPaidScans);
  return tier?.name ?? "free";
}

/** Convenience helper for any UI that needs to clamp a suggestion array. */
export function visibleSuggestionCount(
  totalSuggestions: number,
  totalPaidScans: number | null | undefined,
  isActiveSubscriber = false
): number {
  return Math.min(
    getSuggestionLimit(totalPaidScans, isActiveSubscriber),
    totalSuggestions
  );
}

/**
 * Gates paid resume templates (Epic 2) and the top suggestion tier above.
 * Only "active" grants access. users.subscription_status is written ONLY by
 * the apply_subscription_event() SQL function (migration 006), which the
 * signed Dodo webhook calls - never by the browser. Accepts a plain row/partial-row shape rather than a
 * specific ORM type so any caller (a full users-table row, or just the
 * one column selected) can use it without an extra query or a cast.
 */
export function isSubscriber(
  user: { subscription_status?: string | null } | null | undefined
): boolean {
  return user?.subscription_status === "active";
}

// ---------------------------------------------------------------------------
// Monthly subscriptions (Dodo Payments). EVERY paid plan includes every
// feature (all templates, PDF export, all tools). Only the COUNTS differ, and
// all of them live here - change a number here and nowhere else.
//
//   scansPerPeriod      scans added to the balance each paid billing period.
//                       Unused scans carry over (they are normal credits).
//   suggestionLimit     rewritten bullets shown per scan (1000 = "all").
//   analyzeHourlyLimit  abuse guard: analyses allowed per rolling hour.
//
// The price is NOT used to charge anyone: the real price is the product you
// create in the Dodo dashboard. priceUsd is only what the pricing cards show,
// so keep the two equal.
// ---------------------------------------------------------------------------
export type SubscriptionPlan = "base" | "pro";

export interface SubscriptionTier {
  plan: SubscriptionPlan;
  label: string;
  priceUsd: number;
  scansPerPeriod: number;
  suggestionLimit: number;
  analyzeHourlyLimit: number;
}

export const SUBSCRIPTION_TIERS: Record<SubscriptionPlan, SubscriptionTier> = {
  base: {
    plan: "base",
    label: "Base",
    priceUsd: 9,
    scansPerPeriod: 30,
    suggestionLimit: 10,
    analyzeHourlyLimit: 15,
  },
  pro: {
    plan: "pro",
    label: "Pro",
    priceUsd: 19,
    scansPerPeriod: 100,
    suggestionLimit: 1000,
    analyzeHourlyLimit: 30,
  },
};

export function isSubscriptionPlan(value: unknown): value is SubscriptionPlan {
  return value === "base" || value === "pro";
}

export function getSubscriptionTier(
  plan: string | null | undefined
): SubscriptionTier | null {
  return isSubscriptionPlan(plan) ? SUBSCRIPTION_TIERS[plan] : null;
}
