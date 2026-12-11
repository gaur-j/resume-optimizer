import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import DodoPayments from "dodopayments";
import {
  handleDodoWebhook,
  type ApplyArgs,
  type WebhookDeps,
} from "@/lib/billing/webhook";
import type { SubscriptionPlan } from "@/lib/plan";
import {
  USER_A,
  WEBHOOK_SECRET,
  sign,
  subscriptionEvent,
  type EventOptions,
} from "../helpers/dodo";

// REAL signature verification, through the Dodo SDK.
const sdk = new DodoPayments({ bearerToken: "test", environment: "test_mode" });

const PRODUCTS: Record<string, SubscriptionPlan> = {
  prod_base: "base",
  prod_pro: "pro",
};

let applied: ApplyArgs[];
let reports: { scope: string; message: string }[];
let applyBehavior: "ok" | "unknown_customer" | "user_mismatch" | "duplicate" | "throw";

function deps(): WebhookDeps {
  return {
    verify: (body, headers) =>
      sdk.webhooks.unwrap(body, { headers, key: WEBHOOK_SECRET }),
    apply: async (args) => {
      applied.push(args);
      if (applyBehavior === "throw") throw new Error("database is down");
      return {
        outcome: applyBehavior === "ok" ? "applied" : applyBehavior,
        granted: args.p_grant_scans,
      };
    },
    planForProductId: (id) => PRODUCTS[id] ?? null,
    report: async (scope, error) => {
      reports.push({ scope, message: error instanceof Error ? error.message : String(error) });
    },
  };
}

async function deliver(o: EventOptions = {}, signOpts: Parameters<typeof sign>[1] = {}) {
  const body = subscriptionEvent(o);
  return handleDodoWebhook(body, sign(body, signOpts), deps());
}

beforeEach(() => {
  applied = [];
  reports = [];
  applyBehavior = "ok";
});

describe("signature checking (real SDK, independent signer)", () => {
  test("a correctly signed event is accepted", async () => {
    const r = await deliver();
    assert.equal(r.status, 200);
    assert.equal(applied.length, 1);
  });

  test("a wrong secret is rejected and nothing is applied", async () => {
    const other = "whsec_" + Buffer.from("a-completely-different-secret-key!!").toString("base64");
    const r = await deliver({}, { secret: other });
    assert.equal(r.status, 401);
    assert.equal(applied.length, 0);
  });

  test("a tampered body is rejected", async () => {
    const body = subscriptionEvent({ status: "on_hold" });
    const headers = sign(body);
    const tampered = body.replace("on_hold", "active");
    const r = await handleDodoWebhook(tampered, headers, deps());
    assert.equal(r.status, 401);
    assert.equal(applied.length, 0);
  });

  test("a replayed event with an old timestamp is rejected", async () => {
    const old = Math.floor(Date.now() / 1000) - 60 * 60; // 1 hour ago
    const r = await deliver({}, { timestamp: old });
    assert.equal(r.status, 401);
    assert.equal(applied.length, 0);
  });

  test("a far-future timestamp is rejected", async () => {
    const future = Math.floor(Date.now() / 1000) + 60 * 60;
    assert.equal((await deliver({}, { timestamp: future })).status, 401);
  });

  test("missing signature headers are rejected", async () => {
    const body = subscriptionEvent();
    const r = await handleDodoWebhook(body, {}, deps());
    assert.equal(r.status, 401);
    assert.equal(applied.length, 0);
  });

  test("a 401 reveals nothing about why", async () => {
    const r = await deliver({}, { secret: "whsec_" + Buffer.from("nope-nope-nope-nope-nope-nope!").toString("base64") });
    assert.deepEqual(r.body, { error: "Invalid signature" });
  });
});

describe("what a verified event does", () => {
  test("active on Base grants the Base allowance for that period", async () => {
    await deliver({ type: "subscription.active", productId: "prod_base" });
    const a = applied[0];
    assert.equal(a.p_plan, "base");
    assert.equal(a.p_status, "active");
    assert.equal(a.p_grant_scans, 30);
    assert.equal(a.p_period_key, "2026-12-31T10:00:00.000Z");
    assert.equal(a.p_subscription_id, "sub_1");
    assert.equal(a.p_customer_id, "cus_1");
    assert.equal(a.p_claimed_user_id, USER_A);
    assert.equal(a.p_webhook_id, "msg_test_1");
  });

  test("renewed on Pro grants the Pro allowance", async () => {
    await deliver({ type: "subscription.renewed", productId: "prod_pro" });
    assert.equal(applied[0].p_plan, "pro");
    assert.equal(applied[0].p_grant_scans, 100);
  });

  test("the period key is the same for different spellings of one instant", async () => {
    await deliver({ nextBillingDate: "2026-12-31T10:00:00Z" });
    await deliver({ nextBillingDate: "2026-12-31T10:00:00.000000Z" });
    assert.equal(applied[0].p_period_key, applied[1].p_period_key);
  });

  test("the STATUS decides, not the event name: 'renewed' + cancelled grants nothing", async () => {
    await deliver({ type: "subscription.renewed", status: "cancelled" });
    assert.equal(applied[0].p_grant_scans, 0);
    assert.equal(applied[0].p_status, "cancelled");
    assert.equal(applied[0].p_period_key, null);
  });

  for (const status of ["on_hold", "past_due", "paused", "failed", "expired", "cancelled", "pending"]) {
    test(`status '${status}' never grants scans`, async () => {
      await deliver({ type: "subscription.active", status });
      assert.equal(applied[0].p_grant_scans, 0, status);
    });
  }

  for (const type of ["subscription.updated", "subscription.plan_changed", "subscription.on_hold", "subscription.cancelled", "subscription.paused"]) {
    test(`${type} never grants scans, even when active`, async () => {
      await deliver({ type, status: "active" });
      assert.equal(applied[0].p_grant_scans, 0, type);
    });
  }

  test("an active subscription with no billing date is refused a grant and reported", async () => {
    await deliver({ nextBillingDate: null });
    assert.equal(applied[0].p_grant_scans, 0);
    assert.ok(reports.some((r) => /billing date/.test(r.message)));
  });

  test("cancel-at-period-end is passed through", async () => {
    await deliver({ cancelAtNext: true });
    assert.equal(applied[0].p_cancel_at_period_end, true);
  });

  test("metadata.user_id that is not a UUID is ignored, not trusted", async () => {
    await deliver({ userId: "not-a-uuid'; DROP TABLE users;--" });
    assert.equal(applied[0].p_claimed_user_id, null);
  });

  test("metadata without a user id is fine: the customer link decides", async () => {
    await deliver({ userId: null });
    assert.equal(applied[0].p_claimed_user_id, null);
  });
});

describe("events and products we do not handle", () => {
  test("payment and other non-subscription events are ignored", async () => {
    const body = JSON.stringify({ type: "payment.succeeded", timestamp: "2026-12-01T10:00:05Z", data: {} });
    const r = await handleDodoWebhook(body, sign(body), deps());
    assert.equal(r.status, 200);
    assert.equal(applied.length, 0);
  });

  test("a subscription for an unknown product is reported, not applied", async () => {
    const r = await deliver({ productId: "prod_someone_elses" });
    assert.equal(r.status, 200);
    assert.equal(applied.length, 0);
    assert.ok(reports.some((x) => /unknown product/i.test(x.message)));
  });

  test("a signed but malformed subscription event is reported, not applied", async () => {
    const body = JSON.stringify({
      type: "subscription.active",
      timestamp: "2026-12-01T10:00:05Z",
      data: { subscription_id: "sub_1", status: "active" },
    });
    const r = await handleDodoWebhook(body, sign(body), deps());
    assert.equal(r.status, 200);
    assert.equal(applied.length, 0);
    assert.ok(reports.length >= 1);
  });

  test("an invented status is refused", async () => {
    await deliver({ status: "super_active" });
    assert.equal(applied.length, 0);
    assert.ok(reports.length >= 1);
  });
});

describe("failure handling", () => {
  test("a database error answers 500 so Dodo retries, and is reported", async () => {
    applyBehavior = "throw";
    const r = await deliver();
    assert.equal(r.status, 500);
    assert.ok(reports.some((x) => /database is down/.test(x.message)));
  });

  test("a duplicate delivery answers 200 quietly", async () => {
    applyBehavior = "duplicate";
    const r = await deliver();
    assert.equal(r.status, 200);
    assert.equal(reports.length, 0);
  });

  for (const outcome of ["unknown_customer", "user_mismatch"] as const) {
    test(`${outcome} answers 200 (a retry cannot fix it) and raises an alert`, async () => {
      applyBehavior = outcome;
      const r = await deliver();
      assert.equal(r.status, 200);
      assert.ok(reports.some((x) => x.message.includes(outcome)));
    });
  }
});
