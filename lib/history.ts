import { validateATSAnalysis, validateBulletRewrites } from "./ai-validate";
import { validateExportResume } from "./export-validate";
import { renderFullText } from "./resume-edits";
import type { ATSAnalysis } from "@/types/analysis";

export const scanIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export type ScanSummary = {
  id: string;
  created_at: string;
  job_key: string;
  job_title: string;
  ats_score: number;
  previous_score: number | null;
  scans_for_job: number;
};

export function readReport(raw: unknown, limit: number) {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  try {
    const atsAnalysis = validateATSAnalysis(data.ats_analysis);
    const tailoredResume = validateExportResume(data.tailored_resume);
    tailoredResume.full_text = renderFullText(tailoredResume.sections);
    const saved = data.tailored_resume as Record<string, unknown>;
    if (Array.isArray(saved.keywords_added)) {
      tailoredResume.keywords_added = saved.keywords_added
        .filter((entry): entry is string => typeof entry === "string")
        .slice(0, 50);
    }
    const rewrites = validateBulletRewrites(data.bullet_rewrites);
    const total = data.total_suggestions_available;
    return {
      atsAnalysis,
      tailoredResume,
      bulletRewrites: rewrites.slice(0, limit),
      totalSuggestionsAvailable:
        typeof total === "number"
          ? Math.max(total, rewrites.length)
          : rewrites.length,
    };
  } catch {
    return null;
  }
}

export function keywordProgress(previous: string[], current: ATSAnalysis) {
  const key = (word: string) => word.trim().toLowerCase();
  const matched = new Set(current.matched_keywords.map(key));
  const missing = new Set(current.missing_keywords.map(key));
  return {
    resolved: previous.filter(
      (word) => matched.has(key(word)) && !missing.has(key(word)),
    ),
    remaining: current.missing_keywords,
  };
}

export function scanDate(value: string) {
  return (
    new Date(value).toLocaleString("en-GB", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}
