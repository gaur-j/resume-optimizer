"use client";

import type { Dispatch } from "react";
import type { Review, ReviewAction } from "@/lib/resume-edits";
import { Check, X, Lock, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { getSuggestionAccess } from "@/lib/suggestion-access";
import type { BulletRewrite, TailoredResumeLine } from "@/types/analysis";

type Props = {
  bulletRewrites: BulletRewrite[];
  review: Review[];
  dispatch: Dispatch<ReviewAction>;
  lines: TailoredResumeLine[];
  totalSuggestionsAvailable?: number;
  /** Whether this user has ever purchased credits — unlocks every suggestion. */
  suggestionLimit: number;
  /** Active subscription plan ("base" | "pro"), or null. Set by the server. */
  subscriptionPlan?: string | null;
  /** Opens the buy-credits modal. */
  onUpgradeClick?: () => void;
};

export default function SuggestedChanges({
  bulletRewrites,
  review,
  dispatch,
  lines,
  totalSuggestionsAvailable,
  suggestionLimit,
  subscriptionPlan,
  onUpgradeClick,
}: Props) {
  const visible = bulletRewrites; // server already truncated this if free-tier
  const total = totalSuggestionsAvailable ?? visible.length;
  const visibleCount = visible.length;
  const lockedCount = Math.max(0, total - visibleCount);
  const access = getSuggestionAccess({
    visibleCount,
    total,
    suggestionLimit,
    subscriptionPlan,
  });

  const acceptedCount = review.filter(
    (item) => item.status === "accepted",
  ).length;
  const rejectedCount = review.filter(
    (item) => item.status === "rejected",
  ).length;
  const pendingCount = visibleCount - acceptedCount - rejectedCount;
  const matched = review.filter(
    (item) => item.status === "pending" && item.target,
  ).length;

  if (visibleCount === 0 && lockedCount === 0) return null;

  const reviewedCount = acceptedCount + rejectedCount;
  const progressPct =
    visible.length > 0 ? (reviewedCount / visible.length) * 100 : 0;

  return (
    <div className="min-w-0">
      {/* Header */}
      <div className="mb-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <Sparkles
              className="h-4 w-4 shrink-0 text-primary sm:h-5 sm:w-5"
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              Suggested changes
            </h2>
            {access.badge && (
              <span className="whitespace-nowrap rounded-full border border-warning/30 bg-warning/15 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-warning">
                {access.badge}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {acceptedCount} accepted · {rejectedCount} rejected · {pendingCount}{" "}
            pending
          </p>
        </div>

        {visible.length > 0 && (
          <div className="flex w-full shrink-0 gap-2 sm:w-auto sm:gap-2.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                dispatch({ type: "acceptAll", suggestions: visible });
                trackEvent("rewrite_accepted", {
                  method: "bulk",
                  count: matched,
                });
              }}
              className="flex-1 sm:flex-none"
              disabled={!matched}
            >
              {matched < pendingCount ? "Accept matched" : "Accept all"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="flex-1 text-destructive hover:bg-destructive/10 hover:text-destructive sm:flex-none"
              onClick={() => dispatch({ type: "rejectAll" })}
              disabled={pendingCount === 0}
            >
              Reject all
            </Button>
          </div>
        )}
      </div>

      {/* Progress bar */}
      {visible.length > 0 && (
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-foreground">Review progress</span>

            <span className="tabular-nums text-muted-foreground">
              {reviewedCount} of {visible.length} reviewed
            </span>
          </div>

          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-valuenow={Math.round(progressPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Suggestion review progress"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {pendingCount === 0 && (
            <div className="mt-3 flex items-center gap-2 text-xs font-medium text-approved">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              All available suggestions reviewed.
            </div>
          )}
        </div>
      )}

      <div className="space-y-4 sm:space-y-5">
        {visible.map((b, i) => {
          const { status: s, target, selected } = review[i];

          if (s === "accepted") {
            return (
              <div
                key={i}
                className="motion-safe:animate-in motion-safe:fade-in rounded-xl border border-approved/30 bg-approved/10 p-4 sm:p-5"
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-approved text-white">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm leading-relaxed text-foreground">
                      {selected}
                    </p>
                    <p className="mt-2 text-xs font-medium text-approved">
                      Applied to your tailored resume
                    </p>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "undo", index: i })}
                      className="mt-2 inline-flex min-h-9 items-center gap-2 text-sm underline"
                    >
                      <Undo2 className="h-4 w-4" aria-hidden="true" /> Undo
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          if (s === "rejected") {
            return (
              <div
                key={i}
                className="motion-safe:animate-in motion-safe:fade-in rounded-xl border border-border bg-secondary/50 p-4 sm:p-5"
              >
                <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
                  <p className="min-w-0 flex-1 break-words text-sm leading-relaxed text-muted-foreground line-through">
                    {b.original}
                  </p>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "undo", index: i })}
                    className="flex w-full shrink-0 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:justify-start sm:border-transparent sm:bg-transparent"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Undo
                  </button>
                </div>
              </div>
            );
          }

          // pending
          return (
            <div
              key={i}
              className="rounded-xl border border-border bg-background p-4 sm:p-5"
            >
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Original
              </div>
              <p className="mb-4 break-words text-sm leading-relaxed text-muted-foreground line-through">
                {b.original}
              </p>

              {(!target || target.text !== b.original) && (
                <label className="mb-4 block text-sm font-medium">
                  Choose the line to replace in your tailored resume
                  <select
                    className="mt-2 block w-full min-w-0 rounded-lg border bg-background p-2 text-sm"
                    value={target ? lines.indexOf(target) : ""}
                    onChange={(event) =>
                      dispatch({
                        type: "target",
                        index: i,
                        line: event.target.value
                          ? lines[Number(event.target.value)]
                          : undefined,
                      })
                    }
                  >
                    <option value="">Select a line</option>
                    {lines.map((line, index) => (
                      <option
                        key={index}
                        value={index}
                        disabled={review.some(
                          (r, j) => i !== j && r.target === line,
                        )}
                      >
                        {index + 1}. {line.text}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="space-y-3">
                {b.rewritten_options.map((opt, j) => (
                  <div
                    key={j}
                    className="group flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3 transition-colors hover:border-primary/40 hover:bg-primary/10 sm:flex-row sm:items-start sm:p-4"
                  >
                    <div className="flex min-w-0 flex-1 gap-3">
                      <Sparkles
                        className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <p className="min-w-0 break-words text-sm leading-relaxed text-foreground">
                        {opt}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full shrink-0 border-primary/30 text-primary shadow-sm hover:bg-primary hover:text-primary-foreground sm:w-auto"
                      disabled={!target}
                      onClick={() => {
                        dispatch({ type: "accept", index: i, text: opt });
                        trackEvent("rewrite_accepted", {
                          method: "single",
                          count: 1,
                        });
                      }}
                    >
                      <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      Use this
                    </Button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => dispatch({ type: "reject", index: i })}
                className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-md bg-secondary/50 px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:justify-start sm:bg-transparent"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reject this suggestion
              </button>
            </div>
          );
        })}

        {/* Upgrade box: only when this plan actually hides suggestions */}
        {access.teaserTitle && (
          <div className="mt-6 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-5 sm:p-6">
            <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3 sm:items-center sm:gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary sm:h-12 sm:w-12">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground sm:text-base">
                    {access.teaserTitle}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                    {access.teaserBody}
                  </p>
                </div>
              </div>
              {access.action === "upgrade_pro" ? (
                <Button
                  render={<Link href="/dashboard/settings" />}
                  className="w-full shrink-0 bg-primary shadow-md hover:bg-primary/90 sm:w-auto"
                >
                  {access.buttonLabel}
                </Button>
              ) : (
                <Button
                  render={
                    onUpgradeClick ? undefined : (
                      <Link href="/dashboard/settings#billing" />
                    )
                  }
                  onClick={onUpgradeClick}
                  className="w-full shrink-0 bg-primary shadow-md hover:bg-primary/90 sm:w-auto"
                >
                  {access.buttonLabel}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
