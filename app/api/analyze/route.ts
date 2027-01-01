import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { analyzeATS, rewriteBullets, tailorResume } from "@/lib/ai";
import { extractBullets } from "@/lib/utils";
import { getSuggestionLimit, isPaidUser, isSubscriber } from "@/lib/plan";
import { checkRateLimits, analyzeRateLimitsFor } from "@/lib/rate-limit";
import {
  MAX_JD_CHARS,
  MAX_JSON_BODY_BYTES,
  MAX_RESUME_CHARS,
} from "@/lib/limits";
import { PayloadTooLargeError, readLimitedJson } from "@/lib/request-body";
import { reportError } from "@/lib/monitoring";

import { reserveScan, releaseScan, scanRequestId } from "@/lib/scan-request";
import { rewardInvite } from "@/lib/referral";
import { rewriteCandidates } from "@/lib/rewrite-candidates";
import type { AnalyzeApiResponse } from "@/types/analysis";

export const maxDuration = 120;

interface ConsumeCreditResult {
  success: boolean;
  remaining_credits: number;
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  let pending: { id: string; userId: string } | undefined;

  try {
    // Check authentication
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Parse request body (byte-capped; see lib/request-body.ts)
    const body = (await readLimitedJson(request, MAX_JSON_BODY_BYTES)) as {
      resume_text?: unknown;
      jd_text?: unknown;
      job_title?: unknown;
    } | null;

    // Must be strings, non-empty, and within the cost ceiling. These run
    // BEFORE a credit is consumed or any LLM call is made.
    if (
      typeof body?.resume_text !== "string" ||
      typeof body?.jd_text !== "string" ||
      !body.resume_text.trim() ||
      !body.jd_text.trim()
    ) {
      return NextResponse.json(
        { error: "Resume and job description are required" },
        { status: 400 },
      );
    }

    if (body.resume_text.length > MAX_RESUME_CHARS) {
      return NextResponse.json(
        {
          error: `Your resume is too long (max ${MAX_RESUME_CHARS.toLocaleString()} characters).`,
        },
        { status: 413 },
      );
    }

    if (body.jd_text.length > MAX_JD_CHARS) {
      return NextResponse.json(
        {
          error: `The job description is too long (max ${MAX_JD_CHARS.toLocaleString()} characters).`,
        },
        { status: 413 },
      );
    }

    const key = request.headers.get("Idempotency-Key");
    if (key !== null && !/^[a-zA-Z0-9_-]{1,128}$/.test(key)) {
      return NextResponse.json(
        { error: "Invalid request key." },
        { status: 400 },
      );
    }

    const resume_text = body.resume_text;
    const jd_text = body.jd_text;

    // Plan first: it decides this user's rate limit and how many suggestions
    // they see. If this lookup fails we fall back to the free tier (never
    // more access than they are entitled to).
    const { data: planRow } = await supabase
      .from("users")
      .select(
        "scan_credits, total_paid_scans, subscription_status, subscription_plan",
      )
      .eq("id", user.id)
      .single();
    const subscribed = isSubscriber(planRow);
    const subscriptionPlan = subscribed
      ? (planRow?.subscription_plan ?? null)
      : null;

    // --- RATE LIMITING ---
    const rateLimitFailure = await checkRateLimits(
      supabase,
      user.id,
      analyzeRateLimitsFor(subscriptionPlan),
    );

    if (rateLimitFailure) {
      return NextResponse.json(
        {
          error:
            "You're doing that too often. Please slow down and try again shortly.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimitFailure.retryAfterSeconds),
          },
        },
      );
    }

    const totalPaid = planRow?.total_paid_scans || 0;
    const suggestionLimit = getSuggestionLimit(
      totalPaid,
      subscribed,
      subscriptionPlan,
    );

    if (key) {
      const id = scanRequestId(user.id, key, resume_text, jd_text);
      const reservation = await reserveScan(supabase, user.id, id);
      if (!reservation.claimed) {
        const report = reservation.report;
        if (!report) {
          return NextResponse.json(
            { error: "This scan is still running. Try again shortly." },
            { status: 409, headers: { "Retry-After": "5" } },
          );
        }
        return NextResponse.json<AnalyzeApiResponse>({
          success: true,
          data: {
            scan_id: id,
            ats_analysis: report.ats_analysis,
            bullet_rewrites: report.bullet_rewrites.slice(0, suggestionLimit),
            total_suggestions_available: report.total_suggestions_available,
            tailored_resume: report.tailored_resume,
            is_paid_user: isPaidUser(totalPaid),
            suggestion_limit: suggestionLimit,
            subscription_plan: subscriptionPlan,
            remaining_credits: planRow?.scan_credits ?? null,
          },
        });
      }
      pending = { id, userId: user.id };
    }

    // --- ATOMIC CREDIT CONSUME ---
    const { data: creditResult, error: creditError } = await supabase
      .rpc("consume_scan_credit", { p_user_id: user.id })
      .single<ConsumeCreditResult>();

    if (creditError) {
      console.error("Credit consume RPC failed:", creditError);
      return NextResponse.json(
        { error: "Failed to check credits. Please try again." },
        { status: 500 },
      );
    }

    if (!creditResult?.success) {
      return NextResponse.json(
        { error: "Insufficient credits. Please purchase more scans." },
        { status: 402 },
      );
    }

    const remainingCredits = creditResult.remaining_credits;

    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(90_000),
    ]);

    try {
      // --- PARALLELIZED: steps 1 and 2 don't depend on each other ---
      // analyzeATS() scores the resume against the JD. rewriteBullets()
      // only needs the extracted bullets + JD text — it never reads
      // atsAnalysis. Running them concurrently removes one full AI
      // round-trip from the user's wait time. tailorResume() genuinely
      // depends on atsAnalysis's keyword lists, so it still runs after.
      const { selected: bullets, remaining } = rewriteCandidates(
        extractBullets(resume_text),
        suggestionLimit,
      );

      const [atsAnalysis, allBulletRewrites, prior] = await Promise.all([
        analyzeATS(resume_text, jd_text, signal),
        bullets.length > 0
          ? rewriteBullets(bullets, jd_text, signal)
          : Promise.resolve([]),
        supabase
          .from("scans")
          .select("id")
          .eq("user_id", user.id)
          .not("result_json", "is", null)
          .limit(1),
      ]);

      // 3. Generate Tailored Resume (LOOPHOLE CLOSED)
      // By passing an empty array `[]` for bulletRewrites, the AI will
      // ONLY do basic keyword insertion on the tailored resume. The
      // premium rewrites are forced to stay inside the "Suggested
      // Changes" panel!
      const tailoredResume = await tailorResume(
        resume_text,
        jd_text,
        {
          matchedKeywords: atsAnalysis.matched_keywords,
          missingKeywords: atsAnalysis.missing_keywords,
          bulletRewrites: [],
        },
        signal,
      );

      const visibleBulletRewrites = allBulletRewrites.slice(0, suggestionLimit);

      // Count eligible lines beyond this plan without generating locked text.
      const report = {
        job_title:
          typeof body.job_title === "string"
            ? body.job_title.trim().slice(0, 96)
            : "",
        ats_analysis: atsAnalysis,
        bullet_rewrites: visibleBulletRewrites,
        total_suggestions_available: visibleBulletRewrites.length + remaining,
        tailored_resume: tailoredResume,
      };
      const record = {
        resume_text,
        jd_text,
        is_paid: false,
        ats_score: atsAnalysis.overall_score,
        result_json: report,
      };
      // Only the server can complete a reservation. Legacy callers without
      // an idempotency key still perform the original single insert.
      const write = pending
        ? createAdminClient()
            .from("scans")
            .update(record)
            .eq("id", pending.id)
            .eq("user_id", user.id)
            .is("result_json", null)
        : supabase.from("scans").insert({ ...record, user_id: user.id });
      const { data: scanData, error: scanError } = await write
        .select("id")
        .single();

      if (scanError) {
        console.error("Error saving scan:", scanError);
        throw new Error("Failed to save analysis");
      }

      pending = undefined;
      const invite = request.cookies.get("scan_invite")?.value;
      const rewarded =
        user.email_confirmed_at && !prior.data?.length
          ? await rewardInvite(invite, user.id, scanData.id)
          : false;
      const response = NextResponse.json<AnalyzeApiResponse>({
        success: true,
        data: {
          ...report,
          scan_id: scanData.id,
          is_paid_user: isPaidUser(totalPaid),
          suggestion_limit: suggestionLimit,
          subscription_plan: subscriptionPlan,
          remaining_credits: remainingCredits + (rewarded ? 1 : 0),
          referral_rewarded: rewarded,
          repeat_scan: Boolean(prior.data?.length),
        },
      });
      if (invite)
        response.cookies.set("scan_invite", "", {
          maxAge: 0,
          path: "/api/analyze",
        });
      return response;
    } catch (pipelineError) {
      controller.abort();
      // refund_scan_credit is service-role only (clients must not be able
      // to mint credits), so it goes through the admin client.
      const { error: refundError } = await createAdminClient().rpc(
        "refund_scan_credit",
        { p_user_id: user.id },
      );

      if (refundError) {
        console.error(
          "CRITICAL: failed to refund credit after pipeline error:",
          refundError,
          "user:",
          user.id,
        );
      }

      throw pipelineError;
    }
  } catch (error) {
    // Body-parse failures happen before any credit is consumed.
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json(
        { error: "Your resume or job description is too long." },
        { status: 413 },
      );
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    console.error("Analysis error:", error);
    await reportError("analyze.error", error);

    if (error instanceof Error && error.message.includes("API")) {
      return NextResponse.json(
        { error: "AI service error. Please try again." },
        { status: 503 },
      );
    }

    return NextResponse.json(
      { error: "Analysis failed. Please try again." },
      { status: 500 },
    );
  } finally {
    if (pending) {
      try {
        await releaseScan(createAdminClient(), pending.userId, pending.id);
      } catch (error) {
        await reportError("analyze.release", error);
      }
    }
  }
}
