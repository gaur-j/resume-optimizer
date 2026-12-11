import type { SupabaseClient } from "@supabase/supabase-js";
import { getSubscriptionTier } from "@/lib/plan";

export interface RateLimitRule {
  action: string;
  maxRequests: number;
  windowSeconds: number;
}

export interface RateLimitCheck {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Checks and records one request against a rate-limit rule, atomically,
 * via the check_rate_limit() Postgres function in lib/supabase/schema.sql.
 *
 * Fails CLOSED: if the rate-limit check itself errors, the request is
 * denied. This guards paid LLM calls, so an attacker who can make the
 * limiter error (or a DB outage) must not get unmetered access.
 */
export async function checkRateLimit(
  supabase: SupabaseClient,
  userId: string,
  rule: RateLimitRule
): Promise<RateLimitCheck> {
  const { data, error } = await supabase
    .rpc("check_rate_limit", {
      p_user_id: userId,
      p_action: rule.action,
      p_max_requests: rule.maxRequests,
      p_window_seconds: rule.windowSeconds,
    })
    .single<{ allowed: boolean; retry_after_seconds: number }>();

  if (error) {
    console.error(`Rate limit check failed for "${rule.action}":`, error);
    return { allowed: false, retryAfterSeconds: 30 };
  }

  return {
    allowed: data?.allowed ?? false,
    retryAfterSeconds: data?.retry_after_seconds ?? 0,
  };
}

/**
 * Checks a request against several stacked rules (e.g. a tight burst
 * guard + a looser hourly guard). Returns the first rule that fails, or
 * null if every rule passes.
 */
export async function checkRateLimits(
  supabase: SupabaseClient,
  userId: string,
  rules: RateLimitRule[]
): Promise<RateLimitCheck | null> {
  for (const rule of rules) {
    const result = await checkRateLimit(supabase, userId, rule);
    if (!result.allowed) return result;
  }
  return null;
}

/** Rate limit rules for /api/analyze specifically. */
export const ANALYZE_RATE_LIMITS: RateLimitRule[] = [
  { action: "analyze_burst", maxRequests: 3, windowSeconds: 60 },
  { action: "analyze_hourly", maxRequests: 15, windowSeconds: 3600 },
];

/** Analyze limits for a subscriber's plan (Pro gets a higher hourly cap). */
export function analyzeRateLimitsFor(
  plan: string | null | undefined
): RateLimitRule[] {
  const tier = getSubscriptionTier(plan);
  if (!tier) return ANALYZE_RATE_LIMITS;
  return ANALYZE_RATE_LIMITS.map((rule) =>
    rule.action === "analyze_hourly"
      ? { ...rule, maxRequests: tier.analyzeHourlyLimit }
      : rule
  );
}

/**
 * Rate limit rules for /api/create-order. Each call creates a real Razorpay
 * order and a database row, so unmetered calls would let one account fill
 * both with junk. Generous enough for a user who retries a payment dialog.
 */
export const CREATE_ORDER_RATE_LIMITS: RateLimitRule[] = [
  { action: "create_order_burst", maxRequests: 3, windowSeconds: 60 },
  { action: "create_order_hourly", maxRequests: 20, windowSeconds: 3600 },
];

/** Starting a subscription checkout or opening the billing portal. */
export const BILLING_RATE_LIMITS: RateLimitRule[] = [
  { action: "billing_burst", maxRequests: 3, windowSeconds: 60 },
  { action: "billing_hourly", maxRequests: 20, windowSeconds: 3600 },
];

/**
 * Rate limit rules for /api/export. Each call runs a PDF layout engine on
 * the server. Generous enough for someone flipping between templates.
 */
export const EXPORT_RATE_LIMITS: RateLimitRule[] = [
  { action: "export_burst", maxRequests: 10, windowSeconds: 60 },
  { action: "export_hourly", maxRequests: 60, windowSeconds: 3600 },
];
