import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refreshes the Supabase auth session on every request that passes through
 * middleware.ts. Without this, server components can see stale or expired
 * sessions even though the user is still logged in — this was previously
 * missing from the project entirely.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not add logic between createServerClient and getUser().
  // A simple mistake here can make it very hard to debug users
  // being randomly logged out.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (
    !user &&
    /^\/dashboard\/history(?:\/[0-9a-f-]{36})?$/i.test(request.nextUrl.pathname)
  ) {
    const login = new URL("/auth/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname);
    const redirect = NextResponse.redirect(login);
    for (const cookie of supabaseResponse.cookies.getAll())
      redirect.cookies.set(cookie);
    return redirect;
  }

  return supabaseResponse;
}
