"use client";

import { useState } from "react";
import { CheckCircle2, ThumbsDown, ThumbsUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trackEvent } from "@/lib/analytics";

type Props = { overallScore?: number };

type Phase = "ask" | "comment" | "done";

export function FeedbackBar({ overallScore }: Props) {
  const [phase, setPhase] = useState<Phase>("ask");
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [rowId, setRowId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function vote(value: boolean) {
    if (sending) return;
    setSending(true);
    setError("");
    setHelpful(value);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ helpful: value, overall_score: overallScore }),
      });
      if (!response.ok) throw new Error("request failed");
      const data = (await response.json()) as { id?: string };
      setRowId(data.id ?? null);
      trackEvent("feedback_vote", { helpful: value });
      setPhase("comment");
    } catch {
      setError("Couldn't send that. Please try again.");
      setHelpful(null);
    } finally {
      setSending(false);
    }
  }

  async function sendComment() {
    const text = comment.trim();
    if (!text || !rowId || sending) {
      setPhase("done");
      return;
    }
    setSending(true);
    setError("");

    try {
      const response = await fetch("/api/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rowId, comment: text }),
      });
      if (!response.ok) throw new Error("request failed");
      trackEvent("feedback_comment", { helpful: helpful ?? false });
      setPhase("done");
    } catch {
      setError("Couldn't send that. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Score feedback"
      className="rounded-2xl border border-border bg-card p-4 shadow-(--shadow-xs) sm:px-6 sm:py-4"
    >
      {phase === "ask" && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-foreground">
            Was this score helpful?
          </p>
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sending}
              onClick={() => vote(true)}
            >
              <ThumbsUp className="mr-1.5 h-4 w-4" /> Yes
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sending}
              onClick={() => vote(false)}
            >
              <ThumbsDown className="mr-1.5 h-4 w-4" /> Needs work
            </Button>
          </div>
        </div>
      )}

      {phase === "comment" && (
        <div className="space-y-3">
          <label
            htmlFor="feedback-comment"
            className="text-sm font-medium text-foreground"
          >
            {helpful
              ? "Thanks! Anything we could do better? (optional)"
              : "Sorry about that. What felt wrong or missing? (optional)"}
          </label>
          <Textarea
            id="feedback-comment"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength={1000}
            placeholder="One line is plenty."
            className="min-h-[80px] rounded-xl"
          />
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={sending}
              onClick={sendComment}
            >
              {comment.trim() ? "Send" : "Skip"}
            </Button>
          </div>
        </div>
      )}

      {phase === "done" && (
        <p className="flex items-center gap-2 text-sm text-foreground">
          <CheckCircle2 className="h-4 w-4 text-approved" />
          Thanks, this goes straight to the developer.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
