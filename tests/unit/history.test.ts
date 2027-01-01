import { test } from "node:test";
import assert from "node:assert/strict";
import { keywordProgress, readReport } from "@/lib/history";

test("restored reports apply current limits and only confirm newly matched terms", () => {
  const raw = {
    ats_analysis: {
      overall_score: 80,
      sections: { keywords: 72, experience: 88, formatting: 76, skills: 84 },
      matched_keywords: ["TypeScript"],
      missing_keywords: ["SQL"],
    },
    bullet_rewrites: Array(7).fill({
      original: "Before",
      rewritten_options: ["After"],
    }),
    tailored_resume: {
      sections: [
        { heading: "Work", lines: [{ text: "Before", type: "bullet" }] },
      ],
    },
  };
  const report = readReport(raw, 3)!;
  assert.equal(report.bulletRewrites.length, 3);
  assert.equal(report.totalSuggestionsAvailable, 7);
  assert.match(report.tailoredResume.full_text, /Before/);
  assert.deepEqual(
    keywordProgress(["typescript", "Java", "SQL"], report.atsAnalysis),
    {
      resolved: ["typescript"],
      remaining: ["SQL"],
    },
  );
  assert.equal(readReport({}, 3), null);
  assert.equal(readReport(null, 3), null);
});
