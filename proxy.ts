import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/auth/:path*",
    "/api/analyze",
    "/api/billing/:path*",
    "/api/create-order",
    "/api/export",
    "/api/extract-pdf",
    "/api/feedback",
    "/api/templates",
    "/api/user",
    "/api/verify-payment",
  ],
};
