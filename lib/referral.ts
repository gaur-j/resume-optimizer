import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { scanIdPattern } from "@/lib/history";
import { reportError } from "@/lib/monitoring";

// Bind the opening time to the code so eligibility dates come from the server.
export function signedInvite(code: string, opened: string) {
  const value = code + "." + opened;
  const signature = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update("scan-invite:v1:" + value)
    .digest("base64url");
  return value + "." + signature;
}

// A referral outage must never turn a successful analysis into a refund.
export async function rewardInvite(
  cookie: string | undefined,
  userId: string,
  scanId: string,
) {
  if (!cookie) return false;
  const [code, opened] = cookie.split(".");
  if (!scanIdPattern.test(code) || !/^\d{13}$/.test(opened)) return false;
  try {
    if (!safeEqual(cookie, signedInvite(code, opened))) return false;
    const { data, error } = await createAdminClient().rpc("reward_first_scan", {
      p_user: userId,
      p_scan: scanId,
      p_code: code,
      p_opened: new Date(Number(opened)).toISOString(),
    });
    if (error) throw error;
    return data === true;
  } catch (error) {
    await reportError("referral.reward", error);
    return false;
  }
}
