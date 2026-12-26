import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getSuggestionAccess } from "@/lib/suggestion-access";

const base = (o: Partial<Parameters<typeof getSuggestionAccess>[0]> = {}) =>
  getSuggestionAccess({ visibleCount: 10, total: 14, suggestionLimit: 10, subscriptionPlan: "base", ...o });

describe("upgrade box and badge", () => {
  test("REGRESSION: nothing hidden means no upgrade box at all", () => {
    // The old box showed whenever ANY suggestion was visible, even for Pro.
    for (const plan of [null, "base", "pro"]) {
      const a = getSuggestionAccess({ visibleCount: 12, total: 12, suggestionLimit: 1000, subscriptionPlan: plan });
      assert.equal(a.teaserTitle, null, String(plan));
      assert.equal(a.badge, null, String(plan));
      assert.equal(a.action, null, String(plan));
      assert.equal(a.hiddenCount, 0);
    }
  });

  test("REGRESSION: the number is how many are HIDDEN, not how many are visible", () => {
    const a = base();
    assert.equal(a.hiddenCount, 4);
    assert.match(a.teaserTitle!, /^4 more rewrites available$/);
    assert.match(a.teaserBody!, /Showing 10 of 14/);
  });

  test("singular wording for exactly one hidden suggestion", () => {
    const a = base({ visibleCount: 10, total: 11 });
    assert.equal(a.teaserTitle, "1 more rewrite available");
  });

  test("a Base subscriber is sent to Pro, not to the credit-pack shop", () => {
    const a = base();
    assert.equal(a.action, "upgrade_pro");
    assert.equal(a.badge, "Base plan");
    assert.equal(a.buttonLabel, "Upgrade to Pro →");
    assert.match(a.teaserBody!, /Base plan shows 10 per scan/);
  });

  test("a Pro subscriber never sees an upgrade prompt, even if something is hidden", () => {
    const a = getSuggestionAccess({ visibleCount: 50, total: 120, suggestionLimit: 1000, subscriptionPlan: "pro" });
    assert.equal(a.action, null);
    assert.equal(a.teaserTitle, null);
  });

  test("free and credit-pack users still get the credits upgrade", () => {
    const free = getSuggestionAccess({ visibleCount: 3, total: 9, suggestionLimit: 3, subscriptionPlan: null });
    assert.equal(free.action, "buy_credits");
    assert.equal(free.badge, "Free plan");
    assert.equal(free.hiddenCount, 6);
    const pack = getSuggestionAccess({ visibleCount: 8, total: 12, suggestionLimit: 8, subscriptionPlan: null });
    assert.equal(pack.badge, "Credit pack");
    assert.equal(pack.action, "buy_credits");
  });

  test("an unknown or stale plan name is treated as no plan", () => {
    for (const plan of ["enterprise", "BASE", "", undefined]) {
      const a = getSuggestionAccess({ visibleCount: 3, total: 9, suggestionLimit: 3, subscriptionPlan: plan });
      assert.equal(a.action, "buy_credits", String(plan));
    }
  });

  test("odd numbers cannot produce a negative or fractional count", () => {
    assert.equal(getSuggestionAccess({ visibleCount: 10, total: 4, suggestionLimit: 10 }).hiddenCount, 0);
    assert.equal(getSuggestionAccess({ visibleCount: 0, total: 0, suggestionLimit: 3 }).teaserTitle, null);
  });
});

describe("the component really uses it", () => {
  const src = readFileSync("components/dashboard/SuggestedChanges.tsx", "utf8");
  test("SuggestedChanges renders from getSuggestionAccess", () => {
    assert.ok(src.includes("getSuggestionAccess("));
  });
  test("the old always-on teaser and the 'Basic Plan' label are gone", () => {
    assert.ok(!src.includes("visibleCount > 0 &&"));
    assert.ok(!src.includes("Basic Plan"));
    assert.ok(!src.includes("more premium rewrite"));
  });
  test("the Base upgrade goes to the plans page", () => {
    assert.ok(src.includes('href="/dashboard/settings"'));
  });
});
