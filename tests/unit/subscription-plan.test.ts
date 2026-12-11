import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  SUBSCRIPTION_TIERS,
  getSubscriptionTier,
  getSuggestionLimit,
  isSubscriber,
  isSubscriptionPlan,
} from "@/lib/plan";
import { ANALYZE_RATE_LIMITS, analyzeRateLimitsFor } from "@/lib/rate-limit";
import {
  BillingConfigError,
  getDodoEnvironment,
  planForProductId,
  productIdForPlan,
} from "@/lib/billing/dodo";

describe("subscription tiers", () => {
  test("Base and Pro have the agreed counts", () => {
    assert.deepEqual(
      { s: SUBSCRIPTION_TIERS.base.scansPerPeriod, p: SUBSCRIPTION_TIERS.base.suggestionLimit, price: SUBSCRIPTION_TIERS.base.priceUsd },
      { s: 30, p: 10, price: 9 }
    );
    assert.deepEqual(
      { s: SUBSCRIPTION_TIERS.pro.scansPerPeriod, p: SUBSCRIPTION_TIERS.pro.suggestionLimit, price: SUBSCRIPTION_TIERS.pro.priceUsd },
      { s: 100, p: 1000, price: 19 }
    );
  });

  test("Pro is strictly better than Base on every count", () => {
    const { base, pro } = SUBSCRIPTION_TIERS;
    assert.ok(pro.scansPerPeriod > base.scansPerPeriod);
    assert.ok(pro.suggestionLimit > base.suggestionLimit);
    assert.ok(pro.analyzeHourlyLimit >= base.analyzeHourlyLimit);
  });

  test("only known plan names are accepted", () => {
    assert.equal(isSubscriptionPlan("base"), true);
    assert.equal(isSubscriptionPlan("pro"), true);
    for (const bad of ["enterprise", "BASE", "", null, undefined, 1, {}, "__proto__"]) {
      assert.equal(isSubscriptionPlan(bad), false, String(bad));
      assert.equal(getSubscriptionTier(bad as string), null);
    }
  });
});

describe("suggestion limits", () => {
  test("a subscriber gets their plan's limit, regardless of past purchases", () => {
    assert.equal(getSuggestionLimit(0, true, "base"), 10);
    assert.equal(getSuggestionLimit(0, true, "pro"), 1000);
    assert.equal(getSuggestionLimit(99, true, "base"), 10);
  });

  test("an active subscriber with an unknown plan never gets less than the pack tier", () => {
    assert.equal(getSuggestionLimit(0, true), 8);
    assert.equal(getSuggestionLimit(0, true, "nonsense"), 8);
  });

  test("a stale plan name on a NON-subscriber gives nothing extra", () => {
    assert.equal(getSuggestionLimit(0, false, "pro"), 3);
    assert.equal(getSuggestionLimit(1, false, "pro"), 5);
    assert.equal(getSuggestionLimit(5, false, "pro"), 8);
  });

  test("only status 'active' counts as a subscriber", () => {
    assert.equal(isSubscriber({ subscription_status: "active" }), true);
    for (const s of ["on_hold", "cancelled", "expired", "failed", "past_due", "paused", "pending", "ACTIVE", null, undefined]) {
      assert.equal(isSubscriber({ subscription_status: s as string }), false, String(s));
    }
  });
});

describe("analyze rate limits per plan", () => {
  const hourly = (rules: { action: string; maxRequests: number }[]) =>
    rules.find((r) => r.action === "analyze_hourly")!.maxRequests;

  test("no plan keeps the default limits", () => {
    assert.deepEqual(analyzeRateLimitsFor(null), ANALYZE_RATE_LIMITS);
    assert.deepEqual(analyzeRateLimitsFor("junk"), ANALYZE_RATE_LIMITS);
  });

  test("Pro raises only the hourly cap, never the burst cap", () => {
    assert.equal(hourly(analyzeRateLimitsFor("base")), 15);
    assert.equal(hourly(analyzeRateLimitsFor("pro")), 30);
    const burst = (r: { action: string; maxRequests: number }[]) =>
      r.find((x) => x.action === "analyze_burst")!.maxRequests;
    assert.equal(burst(analyzeRateLimitsFor("pro")), burst(ANALYZE_RATE_LIMITS));
    assert.equal(hourly(ANALYZE_RATE_LIMITS), 15, "the shared default must not be mutated");
  });
});

describe("Dodo configuration", () => {
  const keys = ["DODO_PAYMENTS_ENVIRONMENT", "DODO_PRODUCT_ID_BASE", "DODO_PRODUCT_ID_PRO"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  test("the environment must be explicit: no silent default", () => {
    delete process.env.DODO_PAYMENTS_ENVIRONMENT;
    assert.throws(() => getDodoEnvironment(), BillingConfigError);
    process.env.DODO_PAYMENTS_ENVIRONMENT = "production";
    assert.throws(() => getDodoEnvironment(), BillingConfigError);
    process.env.DODO_PAYMENTS_ENVIRONMENT = "test_mode";
    assert.equal(getDodoEnvironment(), "test_mode");
    process.env.DODO_PAYMENTS_ENVIRONMENT = "live_mode";
    assert.equal(getDodoEnvironment(), "live_mode");
  });

  test("product ids map both ways and unknown ids map to nothing", () => {
    process.env.DODO_PRODUCT_ID_BASE = "pdt_base";
    process.env.DODO_PRODUCT_ID_PRO = "pdt_pro";
    assert.equal(productIdForPlan("base"), "pdt_base");
    assert.equal(productIdForPlan("pro"), "pdt_pro");
    assert.equal(planForProductId("pdt_base"), "base");
    assert.equal(planForProductId("pdt_pro"), "pro");
    assert.equal(planForProductId("pdt_other"), null);
    assert.equal(planForProductId(""), null);
  });

  test("a missing product id is an error, and never matches an empty id", () => {
    delete process.env.DODO_PRODUCT_ID_BASE;
    delete process.env.DODO_PRODUCT_ID_PRO;
    assert.throws(() => productIdForPlan("base"), BillingConfigError);
    assert.equal(planForProductId(""), null);
    assert.equal(planForProductId("undefined"), null);
  });
});
