import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimits, BILLING_RATE_LIMITS } from "@/lib/rate-limit";
import { PayloadTooLargeError, readLimitedJson } from "@/lib/request-body";
import { isSubscriber, isSubscriptionPlan } from "@/lib/plan";
import {
  BillingConfigError,
  createDodoClient,
  productIdForPlan,
} from "@/lib/billing/dodo";
import { getOrCreateDodoCustomer } from "@/lib/billing/customers";
import { reportError } from "@/lib/monitoring";

// POST { plan: "base" | "pro" }  ->  { checkout_url }
// The browser only names a plan. The product, price, customer and user id are
// all decided here on the server.
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limited = await checkRateLimits(
      supabase,
      user.id,
      BILLING_RATE_LIMITS
    );
    if (limited) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(limited.retryAfterSeconds) },
        }
      );
    }

    let body: unknown;
    try {
      body = await readLimitedJson(request, 4 * 1024);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        return NextResponse.json(
          { error: "Request too large" },
          { status: 413 }
        );
      }
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const plan = (body as { plan?: unknown } | null)?.plan;
    if (!isSubscriptionPlan(plan)) {
      return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
    }
    if (!user.email) {
      return NextResponse.json(
        { error: "Your account needs an email address to subscribe." },
        { status: 400 }
      );
    }

    // One active subscription at a time. Changes go through the portal.
    const { data: row } = await supabase
      .from("users")
      .select("subscription_status")
      .eq("id", user.id)
      .single();
    if (isSubscriber(row)) {
      return NextResponse.json(
        {
          error:
            "You already have an active subscription. Use Manage subscription.",
        },
        { status: 409 }
      );
    }

    const dodo = createDodoClient();
    const customerId = await getOrCreateDodoCustomer(
      createAdminClient(),
      dodo,
      {
        id: user.id,
        email: user.email,
        fullName: user.user_metadata?.full_name ?? user.user_metadata?.name,
      }
    );

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const session = await dodo.checkoutSessions.create({
      product_cart: [{ product_id: productIdForPlan(plan), quantity: 1 }],
      customer: { customer_id: customerId },
      metadata: { user_id: user.id, plan },
      return_url: `${appUrl}/dashboard/settings?subscription=success`,
    });

    if (!session.checkout_url) {
      throw new Error("Dodo returned no checkout_url");
    }
    return NextResponse.json({ checkout_url: session.checkout_url });
  } catch (error) {
    await reportError("billing-checkout", error);
    if (error instanceof BillingConfigError) {
      return NextResponse.json(
        { error: "Subscriptions are not available right now." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Could not start checkout. Please try again." },
      { status: 500 }
    );
  }
}
