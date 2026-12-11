// lib/billing/webhook.ts
//
// The decision logic for a Dodo webhook, with every side effect injected so
// it can be tested without a network or a database. The route
// (app/api/webhooks/dodo/route.ts) only wires in the real pieces.
//
// Rules this file enforces:
//   * Nothing is trusted until the signature has been verified.
//   * The STATUS in the payload (not the event name) decides access.
//   * Only an active subscription ever receives scans, and only on the
//     "active" and "renewed" events. The database makes it once per period.
//   * A problem a retry cannot fix (unknown product, malformed payload) is
//     reported and answered with 200 so Dodo does not retry forever. A problem
//     a retry CAN fix (database down) answers 500 so Dodo retries.

import { SUBSCRIPTION_TIERS, type SubscriptionPlan } from "@/lib/plan";

export const KNOWN_STATUSES = [
  "pending",
  "active",
  "on_hold",
  "paused",
  "cancelled",
  "failed",
  "expired",
  "past_due",
] as const;
export type SubscriptionStatus = (typeof KNOWN_STATUSES)[number];

/** Arguments of the SQL function apply_subscription_event(). */
export interface ApplyArgs {
  p_webhook_id: string;
  p_event_type: string;
  p_event_at: string;
  p_subscription_id: string;
  p_customer_id: string;
  p_plan: SubscriptionPlan;
  p_status: SubscriptionStatus;
  p_period_key: string | null;
  p_period_end: string | null;
  p_cancel_at_period_end: boolean;
  p_grant_scans: number;
  p_claimed_user_id: string | null;
}

export type ApplyOutcome =
  | "applied"
  | "duplicate"
  | "unknown_customer"
  | "user_mismatch";

export interface WebhookDeps {
  /** Throws if the signature, timestamp or body is not valid. */
  verify(rawBody: string, headers: Record<string, string>): unknown;
  /** Calls apply_subscription_event(). Throws on a database error. */
  apply(args: ApplyArgs): Promise<{ outcome: ApplyOutcome; granted: number }>;
  planForProductId(productId: string): SubscriptionPlan | null;
  report(scope: string, error: unknown, context?: Record<string, string>): Promise<void>;
}

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asIso(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

export async function handleDodoWebhook(
  rawBody: string,
  headers: Record<string, string>,
  deps: WebhookDeps
): Promise<WebhookResult> {
  let event: unknown;
  try {
    event = deps.verify(rawBody, headers);
  } catch {
    // Wrong secret, tampered body, old timestamp... say nothing useful.
    return { status: 401, body: { error: "Invalid signature" } };
  }

  if (!isRecord(event) || typeof event.type !== "string") {
    return { status: 400, body: { error: "Malformed event" } };
  }

  const type = event.type;
  // Payments, refunds, disputes etc. are not needed for access control.
  if (!type.startsWith("subscription.")) {
    return { status: 200, body: { received: true, ignored: type } };
  }

  const webhookId = headers["webhook-id"];
  const data = isRecord(event.data) ? event.data : null;
  const customer = data && isRecord(data.customer) ? data.customer : null;
  const eventAt = asIso(event.timestamp);

  const subscriptionId = data?.subscription_id;
  const productId = data?.product_id;
  const customerId = customer?.customer_id;
  const status = data?.status;

  if (
    !webhookId ||
    !data ||
    !eventAt ||
    typeof subscriptionId !== "string" ||
    typeof productId !== "string" ||
    typeof customerId !== "string" ||
    typeof status !== "string" ||
    !(KNOWN_STATUSES as readonly string[]).includes(status)
  ) {
    await deps.report("dodo-webhook", new Error("Unexpected subscription payload"), {
      event: type,
    });
    return { status: 200, body: { received: true, ignored: "unexpected payload" } };
  }

  const plan = deps.planForProductId(productId);
  if (!plan) {
    await deps.report("dodo-webhook", new Error("Subscription for an unknown product"), {
      event: type,
      product: productId,
    });
    return { status: 200, body: { received: true, ignored: "unknown product" } };
  }

  const periodEnd = asIso(data.next_billing_date);
  const isPaymentEvent =
    type === "subscription.active" || type === "subscription.renewed";
  // Scans only for an active subscription, on a payment event, with a period
  // we can identify. Without a period the database could not make it
  // once-only, so we refuse to guess.
  const grantScans =
    isPaymentEvent && status === "active" && periodEnd
      ? SUBSCRIPTION_TIERS[plan].scansPerPeriod
      : 0;

  if (isPaymentEvent && status === "active" && !periodEnd) {
    await deps.report("dodo-webhook", new Error("Active subscription without a billing date"), {
      event: type,
    });
  }

  const metadata = isRecord(data.metadata) ? data.metadata : null;
  const claimed =
    typeof metadata?.user_id === "string" && UUID_RE.test(metadata.user_id)
      ? metadata.user_id
      : null;

  const args: ApplyArgs = {
    p_webhook_id: webhookId,
    p_event_type: type,
    p_event_at: eventAt,
    p_subscription_id: subscriptionId,
    p_customer_id: customerId,
    p_plan: plan,
    p_status: status as SubscriptionStatus,
    p_period_key: grantScans > 0 ? periodEnd : null,
    p_period_end: periodEnd,
    p_cancel_at_period_end: data.cancel_at_next_billing_date === true,
    p_grant_scans: grantScans,
    p_claimed_user_id: claimed,
  };

  let result: { outcome: ApplyOutcome; granted: number };
  try {
    result = await deps.apply(args);
  } catch (error) {
    await deps.report("dodo-webhook", error, { event: type });
    // 500 makes Dodo retry later; the database function is idempotent.
    return { status: 500, body: { error: "Temporary error" } };
  }

  if (result.outcome === "unknown_customer" || result.outcome === "user_mismatch") {
    await deps.report("dodo-webhook", new Error(`Refused: ${result.outcome}`), {
      event: type,
      subscription: subscriptionId,
    });
  }

  return { status: 200, body: { received: true, outcome: result.outcome } };
}
