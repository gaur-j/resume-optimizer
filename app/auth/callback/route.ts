import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/security";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // `next` is attacker-controllable (it comes from the URL), so it is
  // reduced to a same-origin path; anything else falls back to /dashboard.
  const next = safeRedirectPath(searchParams.get("next"), origin);
  const provider = searchParams.get("provider") ?? "oauth";

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      // Email confirmation may happen long after the signup form was submitted.
      const signup =
        provider === "email"
          ? data.user.email_confirmed_at
          : data.user.created_at;
      const lastSignIn = data.user.last_sign_in_at;
      const isNewUser =
        signup &&
        lastSignIn &&
        Math.abs(Date.parse(lastSignIn) - Date.parse(signup)) < 10_000;

      const redirectUrl = new URL(next, origin);
      if (isNewUser) {
        redirectUrl.searchParams.set("new_user", "1");
        redirectUrl.searchParams.set("method", provider);
      }

      return NextResponse.redirect(redirectUrl);
    }

    console.error("Auth callback error:", error?.message);
  }

  return NextResponse.redirect(
    `${origin}/auth/login?error=Authentication failed. Please try again.`,
  );
}
