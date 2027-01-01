"use client";

import { useState } from "react";
import { GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { trackEvent } from "@/lib/analytics";
import { scanDate } from "@/lib/history";
import { diffResumes } from "@/lib/resume-diff";
import {
  applyReview,
  startReview,
  restoreReview,
  snapshot,
  type Review,
} from "@/lib/resume-edits";
import type { TailoredResume, BulletRewrite } from "@/types/analysis";

type Version = {
  id: string;
  name: string;
  decisions: unknown;
  created_at: string;
};
const size = 10;

export function ResumeVersions({
  scanId,
  resume,
  suggestions,
  review,
  restore,
}: {
  scanId: string;
  resume: TailoredResume;
  suggestions: BulletRewrite[];
  review: Review[];
  restore: (review: Review[]) => void;
}) {
  const [name, setName] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selected, select] = useState("");
  const version = versions.find((v) => v.id === selected);
  const candidate = version
    ? restoreReview(resume, suggestions, version.decisions)
    : startReview(resume, suggestions);
  const changes = candidate
    ? diffResumes(
        applyReview(resume, review),
        applyReview(resume, candidate),
      ).filter((change) => change.type !== "common")
    : [];

  async function load(start: number, save = false) {
    setBusy(true);
    setMessage("");
    try {
      const db = createClient();
      if (save) {
        const { error } = await db.from("resume_versions").insert({
          scan_id: scanId,
          name: name.trim(),
          decisions: snapshot(resume, suggestions, review),
        });
        if (error) return setMessage("Couldn’t save this version. Try again.");
        setName("");
        setMessage("Version saved.");
        trackEvent("resume_version_saved");
      }
      const { data, error } = await db
        .from("resume_versions")
        .select("id,name,decisions,created_at")
        .eq("scan_id", scanId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, start + size);
      if (error)
        return setMessage("Couldn’t load versions. Close and reopen to retry.");
      setVersions(data);
      setOffset(start);
      select(data[0]?.id ?? "");
    } catch {
      setMessage("Check your connection and reopen versions.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="rounded-xl border bg-card px-4 py-3"
      onToggle={(e) => {
        if (e.currentTarget.open && !busy) void load(0);
      }}
    >
      <summary className="cursor-pointer text-sm font-semibold">
        <GitCompareArrows className="mx-2 inline size-4" /> Save or compare
        versions
      </summary>
      <p className="mt-3 text-sm text-muted-foreground">
        Save your review choices with this scan. Restoring replaces unsaved
        edits.
      </p>
      <form
        className="my-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name.trim()) void load(0, true);
        }}
      >
        <Input
          className="h-9 min-w-40 flex-1"
          aria-label="Version name"
          maxLength={72}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Version name"
          disabled={busy}
        />
        <Button type="submit" disabled={busy || !name.trim()}>
          Save version
        </Button>
      </form>

      <p role="status" className="text-sm">
        {busy ? "Updating versions…" : message}
      </p>
      <label className="mt-3 block text-sm font-medium">
        Compare current draft with
        <select
          value={selected}
          onChange={(e) => select(e.target.value)}
          disabled={busy}
          className="mt-1 block w-full rounded-lg border bg-background p-2"
        >
          <option value="">Original tailored resume</option>
          {versions.slice(0, size).map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} · {scanDate(v.created_at)}
            </option>
          ))}
        </select>
      </label>
      <div className="my-2 flex gap-4 text-xs">
        {offset > 0 && (
          <button disabled={busy} onClick={() => load(offset - size)}>
            ← Newer versions
          </button>
        )}
        {versions.length > size && (
          <button disabled={busy} onClick={() => load(offset + size)}>
            Older versions →
          </button>
        )}
      </div>

      <div className="my-3 max-h-60 space-y-2 overflow-auto text-sm">
        {!candidate ? (
          <p>These choices are unavailable for the current report.</p>
        ) : changes.length ? (
          changes.map((change, i) => (
            <p
              key={i}
              className={
                "break-words rounded-md p-2 " +
                (change.type === "added"
                  ? "bg-approved/10"
                  : "bg-correction/10")
              }
            >
              <strong>
                {change.type === "added" ? "Selected · " : "Current · "}
              </strong>
              {change.text}
            </p>
          ))
        ) : (
          <p>Resume text is identical.</p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={busy || !candidate}
        onClick={() => {
          if (candidate) {
            restore(candidate);
            setMessage("Restored. Copy and PDF export use this version.");
            trackEvent("resume_version_restored");
          }
        }}
      >
        Restore {version ? "version" : "original"}
      </Button>
    </details>
  );
}
