import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyReview,
  reviewReducer,
  startReview,
  renderFullText,
} from "@/lib/resume-edits";
import { createPdfBuffer } from "@/lib/export-resume";
import { validateExportResume } from "@/lib/export-validate";
import { extractTextFromPDF } from "@/lib/pdf";
import type { TailoredResume } from "@/types/analysis";

const suggestions = [
  { original: "Built dashboards", rewritten_options: ["Created reports"] },
  { original: "Wrote tests", rewritten_options: ["Automated checks"] },
];
const sections = [
  {
    heading: "Experience",
    order: 0,
    lines: suggestions.map(({ original }, order) => ({
      type: "bullet" as const,
      text: original,
      order,
    })),
  },
];
const resume: TailoredResume = {
  sections,
  full_text: renderFullText(sections),
  changes_summary: {
    bullets_rewritten: 0,
    skills_updated: false,
    summary_updated: false,
  },
  keywords_added: [],
  keywords_matched: [],
  keywords_missing: [],
};

test("Accept all, undo and exported PDF agree with the preview", async () => {
  const review = reviewReducer(startReview(resume, suggestions), {
    type: "acceptAll",
    suggestions,
  });
  const both = applyReview(resume, review);
  assert.match(both.full_text, /Created reports\n• Automated checks/);
  const edited = applyReview(
    resume,
    reviewReducer(review, { type: "undo", index: 0 }),
  );
  assert.match(edited.full_text, /Built dashboards\n• Automated checks/);
  const pdf = await createPdfBuffer(validateExportResume(edited));
  const text = await extractTextFromPDF(Buffer.from(pdf));
  assert.match(text, /Built dashboards/);
  assert.match(text, /Automated checks/);
  assert.doesNotMatch(text, /Wrote tests|Created reports/);
  assert.equal(resume.sections[0].lines[1].text, "Wrote tests");
});

test("Unmatched rewrites require an explicit target and never append text", () => {
  const inputs = [{ ...suggestions[0], original: "Changed by AI" }];
  const initial = startReview(resume, inputs);
  const action = { type: "acceptAll" as const, suggestions: inputs };
  assert.equal(applyReview(resume, reviewReducer(initial, action)), resume);
  const manual = reviewReducer(initial, {
    type: "target",
    index: 0,
    line: sections[0].lines[1],
  });
  const result = applyReview(resume, reviewReducer(manual, action));
  assert.equal(result.sections[0].lines[1].text, "Created reports");
  assert.equal(result.sections[0].lines.length, 2);
});

test("version decisions survive serialization, undo and restore with no copied text", async () => {
  const { snapshot, restoreReview } = await import("@/lib/resume-edits");
  const review = reviewReducer(startReview(resume, suggestions), {
    type: "acceptAll",
    suggestions,
  });
  const saved = snapshot(resume, suggestions, review);
  assert.deepEqual(saved, [
    [0, 0],
    [1, 0],
  ]);
  const reopened = structuredClone(resume);
  const restored = restoreReview(reopened, suggestions, saved)!;
  assert.equal(
    applyReview(reopened, restored).full_text,
    applyReview(resume, review).full_text,
  );
  assert.equal(
    restoreReview(reopened, suggestions, [
      [0, 0],
      [0, 0],
    ]),
    null,
  );
  assert.equal(
    restoreReview(reopened, suggestions, [
      [9, 0],
      [0, 0],
    ]),
    null,
  );
  assert.equal(
    restoreReview(reopened, suggestions, [
      [0, 7],
      [1, 0],
    ]),
    null,
  );
});
