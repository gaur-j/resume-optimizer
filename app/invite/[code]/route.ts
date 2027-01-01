import { signedInvite } from "@/lib/referral";
import { NextResponse } from "next/server";
import { scanIdPattern } from "@/lib/history";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const valid = scanIdPattern.test(code);
  const response = new NextResponse(null, {
    status: 307,
    headers: {
      Location: valid ? "/?invited=1" : "/",
      "Cache-Control": "private, no-store",
    },
  });
  if (!valid) return response;
  response.cookies.set("scan_invite", signedInvite(code, String(Date.now())), {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(request.url).protocol === "https:",
    maxAge: 7 * 86400,
    path: "/api/analyze",
  });
  return response;
}
