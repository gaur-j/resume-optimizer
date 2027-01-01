"use client";

import { useRef } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";
import { Button } from "@/components/ui/button";

export function ScoreCard({
  score,
  previous,
}: {
  score: number;
  previous?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const improved = previous !== undefined && previous < score;

  function draw() {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#11243e";
    ctx.fillRect(0, 0, 960, 500);
    ctx.fillStyle = "#a7d9ff";
    ctx.font = "bold 32px sans-serif";
    ctx.fillText("MY ATS MATCH", 60, 85);
    ctx.fillStyle = "white";
    ctx.font = "bold 116px sans-serif";
    ctx.fillText(
      improved ? previous + " → " + score + "/100" : score + "/100",
      54,
      240,
    );
    ctx.fillStyle = "#324967";
    ctx.fillRect(60, 298, 840, 18);
    ctx.fillStyle = "#6bdcbc";
    ctx.fillRect(60, 298, (840 * score) / 100, 18);
    ctx.font = "bold 38px sans-serif";
    ctx.fillText(
      improved ? "+" + (score - previous) + " points" : "ATS score",
      60,
      427,
    );
    ctx.fillStyle = "#dce9ff";
    ctx.font = "28px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("Get Resume AI  ·  Free ATS checker", 899, 427);
    ctx.textAlign = "left";
  }

  function save() {
    const anchor = document.createElement("a");
    anchor.href = canvas.current!.toDataURL("image/png");
    anchor.download = "ats-score.png";
    anchor.click();
    trackEvent("score_card_download");
  }

  function share() {
    canvas.current?.toBlob(async (blob) => {
      if (!blob) return save();
      const files = [new File([blob], "ats-score.png", { type: "image/png" })];
      if (!navigator.canShare?.({ files })) return save();
      try {
        await navigator.share({
          files,
          text: "Check your ATS match at " + location.origin,
        });
        trackEvent("share", { content_type: "score_card" });
      } catch (error) {
        if ((error as Error).name !== "AbortError")
          toast.error("Use Download PNG to share this card.");
      }
    });
  }

  return (
    <details
      className="rounded-xl border bg-card px-4 py-3"
      onToggle={(e) => {
        if (e.currentTarget.open) draw();
      }}
    >
      <summary className="cursor-pointer text-sm font-medium">
        <Share2 className="mx-2 inline size-4" /> Share my score
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        Only the scores shown here appear on the card. Your resume and job
        details stay private.
      </p>
      <canvas
        ref={canvas}
        width={960}
        height={500}
        className="w-full max-w-md rounded-xl"
        aria-label={
          improved
            ? "Score improved from " + previous + " to " + score
            : "ATS score " + score
        }
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" onClick={share}>
          Share or save
        </Button>
        <Button type="button" variant="outline" onClick={save}>
          Download PNG
        </Button>
      </div>
    </details>
  );
}
