import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalyzeApiResponse } from "@/types/analysis";

type SavedReport = Pick<
  NonNullable<AnalyzeApiResponse["data"]>,
  | "ats_analysis"
  | "bullet_rewrites"
  | "total_suggestions_available"
  | "tailored_resume"
>;

// The same submission can reach different instances. The existing scans primary
// key arbitrates retries before credit consumption. A deliberate new submission
// gets a new key, even for identical content.
export function scanRequestId(
  user: string,
  key: string,
  resume: string,
  job: string,
) {
  const hex = createHash("sha256")
    .update(JSON.stringify(["analysis-v1", user, key, resume, job]))
    .digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

export async function reserveScan(
  db: SupabaseClient,
  userId: string,
  id: string,
) {
  // Do not persist the submitted documents until analysis succeeds.
  const { error } = await db.from("scans").insert({
    id,
    user_id: userId,
    resume_text: "",
    jd_text: "",
    result_json: null,
  });
  if (!error) return { claimed: true } as const;
  if (error.code !== "23505") throw error;

  const { data, error: readError } = await db
    .from("scans")
    .select("result_json")
    .eq("user_id", userId)
    .eq("id", id)
    .single();
  if (readError) throw readError;
  return {
    claimed: false,
    report: data.result_json as SavedReport | null,
  } as const;
}

export async function releaseScan(
  db: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await db
    .from("scans")
    .delete()
    .eq("user_id", userId)
    .eq("id", id)
    .is("result_json", null);
  if (error) console.error("Failed to release pending scan", error.code);
}
