"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SUBSCRIPTION_TIERS, type SubscriptionPlan } from "@/lib/plan";

interface BillingStatus {
  active: boolean;
  plan: SubscriptionPlan | null;
  status: string | null;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
}

const GENERIC_ERROR = "Something went wrong. Please try again.";

async function postJson(url: string, body: unknown = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === "string" ? data.error : GENERIC_ERROR
    );
  }
  return data as Record<string, unknown>;
}

/** Only ever leave the site for an https address the server gave us. */
function goTo(url: unknown) {
  if (typeof url !== "string") throw new Error(GENERIC_ERROR);
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error(GENERIC_ERROR);
  window.location.assign(parsed.toString());
}

const FEATURES_FOR_ALL = "All templates, PDF export, every tool";

function describe(plan: SubscriptionPlan) {
  const tier = SUBSCRIPTION_TIERS[plan];
  return [
    `${tier.scansPerPeriod} scans every month (unused scans carry over)`,
    tier.suggestionLimit >= 1000
      ? "Every rewritten bullet shown"
      : `${tier.suggestionLimit} rewritten bullets per scan`,
    FEATURES_FOR_ALL,
  ];
}

export function SubscriptionPlans() {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/billing/status", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("status");
      const data = (await response.json()) as BillingStatus;
      setStatus(data);
      setLoadFailed(false);
      return data;
    } catch {
      setLoadFailed(true);
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const returning =
      new URLSearchParams(window.location.search).get("subscription") ===
      "success";

    async function run() {
      const first = await load();
      if (cancelled || !returning || first?.active) return;
      // Back from checkout: the confirmation arrives by webhook a few seconds
      // later, so check again for up to ~30 seconds.
      setActivating(true);
      for (let attempt = 0; attempt < 15 && !cancelled; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const next = await load();
        if (next?.active) break;
      }
      if (!cancelled) setActivating(false);
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function subscribe(plan: SubscriptionPlan) {
    setBusy(plan);
    setError(null);
    try {
      const data = await postJson("/api/billing/checkout", { plan });
      goTo(data.checkout_url);
    } catch (e) {
      setError(e instanceof Error ? e.message : GENERIC_ERROR);
      setBusy(null);
    }
  }

  async function manage() {
    setBusy("portal");
    setError(null);
    try {
      const data = await postJson("/api/billing/portal");
      goTo(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : GENERIC_ERROR);
      setBusy(null);
    }
  }

  if (!status) {
    return (
      <p className="mt-4 text-xs text-muted-foreground" aria-live="polite">
        {loadFailed
          ? "Subscription details are unavailable right now."
          : "Loading plans…"}
      </p>
    );
  }

  const trouble = ["on_hold", "past_due", "failed"].includes(
    status.status ?? ""
  );

  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-foreground">Monthly plans</h3>

      <div aria-live="polite" className="mt-2 space-y-2">
        {activating && (
          <p className="rounded-lg bg-secondary/60 px-3 py-2 text-xs text-foreground">
            Payment received. Activating your plan… this can take a few seconds.
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {error}
          </p>
        )}
        {trouble && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            Your last payment did not go through, so your plan is paused. Update
            your payment method to continue.
          </p>
        )}
      </div>

      {status.active && status.plan ? (
        <div className="mt-3 rounded-lg border border-border px-4 py-3">
          <p className="text-sm font-medium text-foreground">
            {SUBSCRIPTION_TIERS[status.plan].label} plan is active
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {status.cancel_at_period_end
              ? "Cancels at the end of this billing period."
              : status.current_period_end
              ? `Renews on ${new Date(
                  status.current_period_end
                ).toLocaleDateString()}.`
              : "Renews monthly."}
          </p>
          <Button
            className="mt-3"
            variant="outline"
            size="sm"
            onClick={manage}
            disabled={busy !== null}
          >
            {busy === "portal" ? "Opening…" : "Manage subscription"}
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(Object.keys(SUBSCRIPTION_TIERS) as SubscriptionPlan[]).map(
              (plan) => {
                const tier = SUBSCRIPTION_TIERS[plan];
                return (
                  <div
                    key={plan}
                    className="flex flex-col rounded-lg border border-border p-4"
                  >
                    <p className="text-sm font-semibold text-foreground">
                      {tier.label}
                    </p>
                    <p className="mt-1 text-2xl font-bold text-foreground">
                      ${tier.priceUsd}
                      <span className="text-sm font-normal text-muted-foreground">
                        {" "}
                        / month
                      </span>
                    </p>
                    <ul className="mt-3 flex-1 space-y-1 text-xs text-muted-foreground">
                      {describe(plan).map((line) => (
                        <li key={line}>• {line}</li>
                      ))}
                    </ul>
                    <Button
                      className="mt-4"
                      size="sm"
                      onClick={() => subscribe(plan)}
                      disabled={busy !== null}
                    >
                      {busy === plan
                        ? "Opening checkout…"
                        : `Subscribe to ${tier.label}`}
                    </Button>
                  </div>
                );
              }
            )}
          </div>
          {status.status && !trouble && (
            <Button
              className="mt-3"
              variant="outline"
              size="sm"
              onClick={manage}
              disabled={busy !== null}
            >
              Billing history
            </Button>
          )}
          {trouble && (
            <Button
              className="mt-3"
              variant="outline"
              size="sm"
              onClick={manage}
              disabled={busy !== null}
            >
              {busy === "portal" ? "Opening…" : "Update payment method"}
            </Button>
          )}
        </>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Cancel anytime. Checkout and taxes are handled by Dodo Payments.
      </p>
    </div>
  );
}
