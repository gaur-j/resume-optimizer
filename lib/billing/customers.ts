// lib/billing/customers.ts
//
// Our server is the ONLY thing that links a user to a Dodo customer. The
// webhook later finds the user through this link, so a payer can never claim
// to be someone else by typing a different email or metadata at checkout.

import type { SupabaseClient } from "@supabase/supabase-js";
import type DodoPayments from "dodopayments";
import { safeDisplayName } from "@/lib/security";

export async function getDodoCustomerId(
  admin: SupabaseClient,
  userId: string
): Promise<string | null> {
  const { data, error } = await admin
    .from("billing_customers")
    .select("dodo_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.dodo_customer_id ?? null;
}

export async function getOrCreateDodoCustomer(
  admin: SupabaseClient,
  dodo: DodoPayments,
  user: { id: string; email: string; fullName?: unknown }
): Promise<string> {
  const existing = await getDodoCustomerId(admin, user.id);
  if (existing) return existing;

  const created = await dodo.customers.create({
    email: user.email,
    name: safeDisplayName(user.fullName, user.email.split("@")[0] || "Customer"),
    metadata: { user_id: user.id },
  });

  // If two checkouts race, the first stored link wins and both use it.
  const { error } = await admin
    .from("billing_customers")
    .upsert(
      { user_id: user.id, dodo_customer_id: created.customer_id },
      { onConflict: "user_id", ignoreDuplicates: true }
    );
  if (error) throw error;

  const stored = await getDodoCustomerId(admin, user.id);
  if (!stored) throw new Error("Dodo customer link was not saved");
  return stored;
}
