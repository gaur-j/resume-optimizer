// Test helpers for Dodo webhooks.
//
// Signing is implemented here from the Standard Webhooks spec (HMAC-SHA256 over
// "<id>.<timestamp>.<body>", key = base64 part of the whsec_ secret). It is
// deliberately NOT the Dodo SDK's own code: the tests then prove that what the
// SDK verifies matches the published spec.

import { createHmac } from "node:crypto";

export const WEBHOOK_SECRET =
  "whsec_" + Buffer.from("test-signing-key-for-dodo-webhooks-123").toString("base64");

export function sign(
  body: string,
  opts: { id?: string; timestamp?: number; secret?: string } = {}
): Record<string, string> {
  const id = opts.id ?? "msg_test_1";
  const timestamp = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  const secret = opts.secret ?? WEBHOOK_SECRET;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return {
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": `v1,${signature}`,
  };
}

export const USER_A = "11111111-1111-4111-8111-111111111111";

export interface EventOptions {
  type?: string;
  status?: string;
  productId?: string;
  customerId?: string;
  subscriptionId?: string;
  nextBillingDate?: string | null;
  userId?: string | null;
  cancelAtNext?: boolean;
  timestamp?: string;
}

/** A subscription webhook body shaped like the Dodo SDK's types. */
export function subscriptionEvent(o: EventOptions = {}): string {
  const data: Record<string, unknown> = {
    payload_type: "Subscription",
    subscription_id: o.subscriptionId ?? "sub_1",
    product_id: o.productId ?? "prod_base",
    status: o.status ?? "active",
    customer: {
      customer_id: o.customerId ?? "cus_1",
      email: "a@example.com",
      name: "A",
    },
    metadata: o.userId === null ? {} : { user_id: o.userId ?? USER_A },
    previous_billing_date: "2026-12-01T10:00:00Z",
    cancel_at_next_billing_date: o.cancelAtNext ?? false,
  };
  if (o.nextBillingDate !== null) {
    data.next_billing_date = o.nextBillingDate ?? "2026-12-31T10:00:00Z";
  }
  return JSON.stringify({
    business_id: "bus_1",
    type: o.type ?? "subscription.active",
    timestamp: o.timestamp ?? "2026-12-01T10:00:05Z",
    data,
  });
}
