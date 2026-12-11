import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimits, BILLING_RATE_LIMITS } from "@/lib/rate-limit";
import { BillingConfigError, createDodoClient } from "@/lib/billing/dodo";
import { getDodoCustomerId } from "@/lib/billing/customers";
import { reportError } from "@/lib/monitoring";

// POST -> { url }  A one-off link to Dodo's customer portal, where the user
// changes plan, updates the card or cancels. We store no cancel logic.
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

    const customerId = await getDodoCustomerId(createAdminClient(), user.id);
    if (!customerId) {
      return NextResponse.json(
        { error: "No subscription found for this account." },
        { status: 404 }
      );
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const portal = await createDodoClient().customers.customerPortal.create(
      customerId,
      { return_url: `${appUrl}/dashboard` }
    );
    return NextResponse.json({ url: portal.link });
  } catch (error) {
    await reportError("billing-portal", error);
    if (error instanceof BillingConfigError) {
      return NextResponse.json(
        { error: "Billing is not available right now." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Could not open the billing portal. Please try again." },
      { status: 500 }
    );
  }
}
