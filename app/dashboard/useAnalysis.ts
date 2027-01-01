import { useRef, useState } from "react";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";
import type { AnalyzeApiResponse } from "@/types/analysis";

export function useAnalysis(initialCredits: number | null) {
  const [credits, setCredits] = useState(initialCredits);
  const [creditsLoading, setCreditsLoading] = useState(false);
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalyzeApiResponse["data"]>();
  const inFlight = useRef(false);
  const submission = useRef<{ body: string; key: string } | null>(null);

  async function fetchCredits() {
    setCreditsLoading(true);
    try {
      const response = await fetch("/api/user");
      if (!response.ok) throw new Error("Unable to load credits");
      setCredits((await response.json()).scan_credits ?? null);
    } catch {
      setCredits(null);
      toast.error("Couldn't load your credits. Please refresh to try again.");
    } finally {
      setCreditsLoading(false);
    }
  }

  async function analyze(
    resumeText: string,
    jobDescription: string,
    jobTitle: string,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError("");
    setResult(undefined);
    try {
      const body = JSON.stringify({
        resume_text: resumeText,
        jd_text: jobDescription,
        job_title: jobTitle.trim(),
      });
      // Reuse the key if a response is lost. A new scan after success is intentional.
      if (submission.current?.body !== body) {
        submission.current = { body, key: crypto.randomUUID() };
      }
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": submission.current.key,
        },
        body,
      });

      const { data, error }: AnalyzeApiResponse = await response.json();
      if (!response.ok || !data) {
        if (response.status === 402) setShowBuyModal(true);
        setError(error || "Analysis failed. Please try again.");
        return;
      }
      submission.current = null;
      setResult(data);
      setCredits(data.remaining_credits);
      if (data.referral_rewarded) {
        toast.success("You and your friend each earned a bonus scan.");
        trackEvent("referral_rewarded");
      }
      if (data.repeat_scan) trackEvent("repeat_scan");
      trackEvent("resume_scan_completed", {
        score: data.ats_analysis.overall_score,
        suggestion_limit: data.suggestion_limit,
      });
    } catch {
      setError(
        "Something went wrong while analyzing your resume. Please try again.",
      );
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  return {
    loading,
    error,
    setError,
    result,
    analyze,
    credits,
    creditsLoading,
    fetchCredits,
    showBuyModal,
    setShowBuyModal,
  };
}
