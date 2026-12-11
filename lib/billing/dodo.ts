// lib/billing/dodo.ts
//
// Everything that touches Dodo Payments configuration lives here. All values
// come from SERVER-ONLY environment variables (no NEXT_PUBLIC_ prefix), and a
// missing or malformed value throws instead of silently falling back: a
// billing integration that "mostly works" is worse than one that refuses.

import DodoPayments from "dodopayments";
import {
  SUBSCRIPTION_TIERS,
  type SubscriptionPlan,
} from "@/lib/plan";

export class BillingConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BillingConfigError";
  }
}

export type DodoEnvironment = "test_mode" | "live_mode";

/** Must be set explicitly, so test keys are never used for real money by accident. */
export function getDodoEnvironment(): DodoEnvironment {
  const value = process.env.DODO_PAYMENTS_ENVIRONMENT;
  if (value === "test_mode" || value === "live_mode") return value;
  throw new BillingConfigError(
    "DODO_PAYMENTS_ENVIRONMENT must be 'test_mode' or 'live_mode'"
  );
}

export function createDodoClient(): DodoPayments {
  const bearerToken = process.env.DODO_PAYMENTS_API_KEY;
  if (!bearerToken) {
    throw new BillingConfigError("DODO_PAYMENTS_API_KEY is not set");
  }
  return new DodoPayments({
    bearerToken,
    environment: getDodoEnvironment(),
    webhookKey: process.env.DODO_PAYMENTS_WEBHOOK_KEY ?? null,
    timeout: 15_000,
    maxRetries: 1,
  });
}

const PRODUCT_ENV: Record<SubscriptionPlan, string> = {
  base: "DODO_PRODUCT_ID_BASE",
  pro: "DODO_PRODUCT_ID_PRO",
};

/** The Dodo product for a plan. The browser never supplies this. */
export function productIdForPlan(plan: SubscriptionPlan): string {
  const id = process.env[PRODUCT_ENV[plan]];
  if (!id) throw new BillingConfigError(`${PRODUCT_ENV[plan]} is not set`);
  return id;
}

/** Reverse lookup used by the webhook. Unknown products return null. */
export function planForProductId(productId: string): SubscriptionPlan | null {
  for (const plan of Object.keys(SUBSCRIPTION_TIERS) as SubscriptionPlan[]) {
    const configured = process.env[PRODUCT_ENV[plan]];
    if (configured && configured === productId) return plan;
  }
  return null;
}
