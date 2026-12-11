import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  SUBSCRIPTION_TIERS,
  isSubscriber,
  getSubscriptionTier,
} from "@/lib/plan";

// GET -> the signed-in user's own subscription (read through RLS) and the
// plan catalogue the pricing cards show.
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: row } = await supabase
    .from("users")
    .select("subscription_status, subscription_plan")
    .eq("id", user.id)
    .single();

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("plan, status, cancel_at_period_end, current_period_end")
    .order("last_event_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const active = isSubscriber(row);
  return NextResponse.json({
    active,
    plan: active
      ? getSubscriptionTier(row?.subscription_plan)?.plan ?? null
      : null,
    status: sub?.status ?? row?.subscription_status ?? null,
    cancel_at_period_end: sub?.cancel_at_period_end ?? false,
    current_period_end: sub?.current_period_end ?? null,
    tiers: Object.values(SUBSCRIPTION_TIERS),
  });
}
