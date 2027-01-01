"use client";

import { readPreview, savePreview } from "@/lib/preview-draft";
import { toast } from "sonner";
import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import dynamic from "next/dynamic";
import { AlertCircle, CheckCircle2, FileSearch, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnalysis } from "./useAnalysis";

import { InviteCard } from "@/components/dashboard/InviteCard";
import { CreditsCard } from "@/components/dashboard/CreditsCard";
import { ResumeUploader } from "@/components/dashboard/ResumeUploader";
import { ResultsPanelSkeleton } from "@/components/dashboard/DashboardSkeletons";
import { NewUserTracker } from "@/components/analytics/NewUserTracker";

const ResultsPanel = dynamic(
  () =>
    import("@/components/dashboard/ResultsPanel").then((m) => m.ResultsPanel),
  { loading: () => <ResultsPanelSkeleton />, ssr: false },
);

const AnalysisProgress = dynamic(
  () =>
    import("@/components/dashboard/AnalysisProgress").then(
      (m) => m.AnalysisProgress,
    ),
  { ssr: false },
);

const BuyCreditsModal = dynamic(
  () =>
    import("@/components/dashboard/BuyCreditsModal").then(
      (m) => m.BuyCreditsModal,
    ),
  { ssr: false },
);

export default function DashboardClient({
  initialCredits,
  job,
  inviteCode,
}: {
  inviteCode?: string;
  initialCredits: number | null;
  job?: { title: string; description: string };
}) {
  const [previewAvailable, setPreviewAvailable] = useState(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (job) return;
    const draft = readPreview();
    if (!draft) return;
    const frame = requestAnimationFrame(() => setPreviewAvailable(true));
    const expiry = window.setTimeout(
      () => {
        readPreview(); // Expired drafts are removed even after an auth redirect.
        setPreviewAvailable(false);
      },
      Math.max(0, draft.expires - Date.now()),
    );
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(expiry);
    };
  }, [job]);

  function dismissPreview() {
    savePreview(null);
    setPreviewAvailable(false);
  }

  function restorePreview() {
    const draft = readPreview();
    dismissPreview();
    if (!draft) {
      toast.error("Your preview expired. Please upload your resume again.");
      return;
    }
    setResumeText(draft.resumeText);
    setJobDescription(draft.jobDescription);
    setRestored(true);
  }

  const [resumeText, setResumeText] = useState("");
  const [jobDescription, setJobDescription] = useState(job?.description ?? "");
  const [jobTitle, setJobTitle] = useState(job?.title ?? "");

  const {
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
  } = useAnalysis(initialCredits);
  const resultsRef = useRef<HTMLDivElement>(null);

  const hasResume = resumeText.trim().length > 0;
  const hasJobDescription = jobDescription.trim().length > 0;
  const canAnalyze = hasResume && hasJobDescription && !loading;

  function handleAnalyze(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!hasResume || !hasJobDescription) {
      setError(
        "Add both your resume and the job description before starting the analysis.",
      );
      return;
    }

    if (credits !== null && credits <= 0) {
      setShowBuyModal(true);
      return;
    }

    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });

    void analyze(resumeText, jobDescription, jobTitle);
  }

  return (
    <main className="min-h-screen bg-background">
      <Suspense fallback={null}>
        <NewUserTracker />
      </Suspense>

      {/* Page header */}
      <section className="border-b border-border/70 bg-background">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary/8 px-2.5 py-1 text-[11px] font-medium text-primary sm:text-xs">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                ATS Resume Analysis
              </div>

              <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
                Optimize your resume for the job
              </h1>

              <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground sm:text-[15px] sm:leading-7">
                Upload your resume, paste the job description, and get an
                actionable ATS analysis with AI-powered improvements.
              </p>
            </div>

            <div className="hidden w-full shrink-0 lg:block lg:w-72">
              <CreditsCard
                credits={credits}
                loading={creditsLoading}
                onBuyMore={() => setShowBuyModal(true)}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Workspace */}
      <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
        <div className="mb-5 lg:hidden">
          <CreditsCard
            credits={credits}
            loading={creditsLoading}
            onBuyMore={() => setShowBuyModal(true)}
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5">
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-(--shadow-xs)">
              <form onSubmit={handleAnalyze} aria-busy={loading}>
                <div className="border-b border-border px-4 py-4 sm:px-6 sm:py-5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <FileSearch className="h-4 w-4" aria-hidden="true" />
                    </div>

                    <div>
                      <h2 className="text-base font-semibold text-foreground">
                        Start a new analysis
                      </h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Your resume and target job are analyzed together.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-6 p-4 sm:space-y-7 sm:p-6">
                  <label className="block text-sm font-semibold">
                    Job title or company{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                    <Input
                      className="mt-2 h-10"
                      placeholder="e.g. Product designer at Acme"
                      maxLength={96}
                      value={jobTitle}
                      disabled={loading}
                      onChange={(e) => setJobTitle(e.target.value)}
                    />
                  </label>
                  {/* Resume */}
                  <div>
                    <div className="mb-3 flex items-end justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          1. Your resume
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Upload the latest version you want to improve.
                        </p>
                      </div>
                      <span className="hidden text-xs text-muted-foreground sm:block">
                        PDF · Max 5MB
                      </span>
                    </div>

                    {previewAvailable && !hasJobDescription && (
                      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
                        <Button
                          type="button"
                          size="sm"
                          onClick={restorePreview}
                        >
                          Use resume and job from preview
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={dismissPreview}
                        >
                          Discard
                        </Button>
                      </div>
                    )}
                    {restored ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border p-4 text-sm">
                        Resume from your preview
                        <Button
                          type="button"
                          variant="outline"
                          disabled={loading}
                          onClick={() => {
                            setRestored(false);
                            setResumeText("");
                          }}
                        >
                          Replace
                        </Button>
                      </div>
                    ) : (
                      <ResumeUploader
                        onExtracted={(text) => {
                          if (previewAvailable) dismissPreview();
                          setResumeText(text);
                          setError("");
                        }}
                        disabled={loading}
                      />
                    )}

                    {hasResume && (
                      <div className="mt-2.5 flex items-center gap-2 text-xs text-success">
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Resume content is ready for analysis.
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3" aria-hidden="true">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Next
                    </span>
                    <div className="h-px flex-1 bg-border" />
                  </div>

                  {/* Job description */}
                  <div>
                    <div className="mb-3 flex items-end justify-between gap-4">
                      <div>
                        <label
                          htmlFor="job-description"
                          className="text-sm font-semibold text-foreground"
                        >
                          2. Target job description
                        </label>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Paste the job posting you want to tailor your resume
                          for.
                        </p>
                      </div>

                      {hasJobDescription && (
                        <span className="shrink-0 text-xs font-medium text-success">
                          Added
                        </span>
                      )}
                    </div>

                    <Textarea
                      id="job-description"
                      value={jobDescription}
                      onChange={(e) => {
                        setJobDescription(e.target.value);
                        if (error) setError("");
                      }}
                      placeholder="Paste the complete job description here..."
                      disabled={loading}
                      aria-describedby="job-description-help"
                      className="min-h-[160px] resize-y rounded-xl border-border bg-background px-4 py-3 text-sm leading-6 sm:min-h-[200px]"
                    />

                    <div
                      id="job-description-help"
                      className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground"
                    >
                      <span>
                        Include responsibilities, requirements, and skills.
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {jobDescription.length.toLocaleString()} chars
                      </span>
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      aria-live="assertive"
                      className="flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/8 p-3.5 text-sm text-destructive"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-medium">
                          We couldn&apos;t start the analysis
                        </p>
                        <p className="mt-1 leading-5 opacity-90">{error}</p>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-border pt-5">
                    <Button
                      type="submit"
                      disabled={!canAnalyze || creditsLoading}
                      className="h-11 w-full rounded-xl text-sm font-semibold shadow-sm sm:h-12"
                    >
                      {loading ? (
                        <>
                          <span
                            className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                            aria-hidden="true"
                          />
                          Analyzing your resume...
                        </>
                      ) : creditsLoading ? (
                        "Checking available scans..."
                      ) : credits !== null && credits <= 0 ? (
                        "Get more scans"
                      ) : (
                        <>
                          Analyze my resume
                          <span className="ml-2" aria-hidden="true">
                            →
                          </span>
                        </>
                      )}
                    </Button>

                    <p className="mt-2.5 text-center text-xs text-muted-foreground">
                      {!hasResume || !hasJobDescription
                        ? "Add both inputs to unlock your ATS analysis."
                        : "Your scan uses one available analysis credit."}
                    </p>
                  </div>
                </div>
              </form>
            </div>

            {/* Results */}
            <div ref={resultsRef} className="scroll-mt-24" aria-live="polite">
              {loading && <AnalysisProgress />}

              {result && !loading && (
                <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-(--shadow-xs)">
                  <div className="border-b border-border px-4 py-4 sm:px-6 sm:py-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-success/10 text-success">
                        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Your analysis is ready
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                          Review the recommendations below and accept the
                          changes you want to keep.{" "}
                          <Link
                            href={"/dashboard/history/" + result.scan_id}
                            className="underline"
                          >
                            View job progress
                          </Link>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 sm:p-6">
                    <ResultsPanel
                      key={result.scan_id}
                      scanId={result.scan_id}
                      atsAnalysis={result.ats_analysis}
                      bulletRewrites={result.bullet_rewrites}
                      tailoredResume={result.tailored_resume}
                      totalSuggestionsAvailable={
                        result.total_suggestions_available
                      }
                      suggestionLimit={result.suggestion_limit}
                      subscriptionPlan={result.subscription_plan}
                      onUpgradeClick={() => setShowBuyModal(true)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-6">
            {inviteCode && <InviteCard code={inviteCode} />}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-(--shadow-xs)">
              <p className="text-sm font-semibold text-foreground">
                Before you analyze
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                A few things that produce better results.
              </p>

              <ul className="mt-4 space-y-3.5">
                {[
                  "Use the resume version you actually send to employers.",
                  "Paste the complete job description, not just the requirements.",
                  "Keep measurable achievements whenever possible.",
                  "Review AI suggestions before accepting them.",
                ].map((tip) => (
                  <li key={tip} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-sm leading-5 text-muted-foreground">
                      {tip}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-primary/15 bg-primary/4 p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    What you&apos;ll get
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    A structured breakdown of your resume&apos;s fit for the
                    target role.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  "ATS score",
                  "Keywords",
                  "Bullet rewrites",
                  "Tailored resume",
                ].map((item) => (
                  <div
                    key={item}
                    className="rounded-lg border border-border/70 bg-background/70 px-3 py-2 text-xs font-medium text-muted-foreground"
                  >
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </section>

      {showBuyModal && (
        <BuyCreditsModal
          onClose={() => setShowBuyModal(false)}
          onSuccess={() => {
            setShowBuyModal(false);
            fetchCredits();
          }}
        />
      )}
    </main>
  );
}
