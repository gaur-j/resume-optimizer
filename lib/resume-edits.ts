import type {
  BulletRewrite,
  TailoredResume,
  TailoredResumeLine,
  TailoredResumeSection,
} from "@/types/analysis";

function renderLineForExport(line: TailoredResumeLine): string {
  if (line.type === "spacer") return "";
  if (line.type === "bullet") {
    const indent = "  ".repeat(line.indent ?? 0);
    return `${indent}• ${line.text}`;
  }
  return line.text;
}

export function renderFullText(sections: TailoredResumeSection[]): string {
  return sections
    .map((section) => {
      const body = section.lines.map(renderLineForExport).join("\n");
      return `${section.heading}\n${body}`.trimEnd();
    })
    .join("\n\n");
}

// Keep targets tied to the original, immutable lines, even after other edits.
export type Review = {
  target?: TailoredResumeLine;
  status: "pending" | "accepted" | "rejected";
  selected?: string;
};

export function editableLines(resume: TailoredResume) {
  return resume.sections.flatMap(({ lines }) =>
    lines.filter(
      ({ type }) =>
        type === "bullet" || type === "paragraph" || type === "text",
    ),
  );
}

export function startReview(
  resume: TailoredResume,
  suggestions: BulletRewrite[],
): Review[] {
  const lines = editableLines(resume);
  const normalize = (text: string) =>
    text
      .replace(/^\s*[•*-]\s*/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const claimed = new Set<TailoredResumeLine>();
  return suggestions.map(({ original }) => {
    const matches = lines.filter(
      (line) => normalize(line.text) === normalize(original),
    );
    const target =
      matches.length === 1 && !claimed.has(matches[0]) ? matches[0] : undefined;
    if (target) claimed.add(target);
    return { status: "pending", target };
  });
}

export type ReviewAction =
  | { type: "restore"; review: Review[] }
  | { type: "target"; index: number; line?: TailoredResumeLine }
  | { type: "accept"; index: number; text: string }
  | { type: "undo"; index: number }
  | { type: "reject"; index: number }
  | { type: "acceptAll"; suggestions: BulletRewrite[] }
  | { type: "rejectAll" };

export function reviewReducer(state: Review[], action: ReviewAction): Review[] {
  if (action.type === "restore") return action.review;
  return state.map((item, i) => {
    if ("index" in action && action.index !== i) return item;
    if (action.type === "undo")
      return { status: "pending", target: item.target };
    if (item.status !== "pending") return item;
    if (action.type === "target") {
      if (action.line && state.some((other) => other.target === action.line))
        return item;
      return { ...item, target: action.line };
    }
    if (action.type === "reject" || action.type === "rejectAll") {
      return { ...item, status: "rejected" };
    }
    const selected =
      action.type === "accept"
        ? action.text
        : action.suggestions[i]?.rewritten_options[0];
    return item.target && selected
      ? { ...item, status: "accepted", selected }
      : item;
  });
}

export function applyReview(
  resume: TailoredResume,
  review: Review[],
): TailoredResume {
  const edits = new Map<TailoredResumeLine, string>();
  for (const { status, target, selected } of review) {
    if (status === "accepted" && target && selected)
      edits.set(target, selected);
  }
  if (!edits.size) return resume;

  const sections = resume.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) =>
      edits.has(line) ? { ...line, text: edits.get(line)! } : line,
    ),
  }));
  return {
    ...resume,
    sections,
    full_text: renderFullText(sections),
    changes_summary: {
      ...resume.changes_summary,
      bullets_rewritten: resume.changes_summary.bullets_rewritten + edits.size,
    },
  };
}

// Persist choices, never line objects. Each row points into this scan's original report.
export function snapshot(
  resume: TailoredResume,
  suggestions: BulletRewrite[],
  review: Review[],
) {
  const lines = editableLines(resume);
  return review.map(({ target, selected, status }, i) => [
    target ? lines.indexOf(target) : -1,
    status === "rejected"
      ? -2
      : selected
        ? suggestions[i].rewritten_options.indexOf(selected)
        : -1,
  ]);
}

export function restoreReview(
  resume: TailoredResume,
  suggestions: BulletRewrite[],
  saved: unknown,
): Review[] | null {
  if (!Array.isArray(saved) || saved.length !== suggestions.length) return null;
  const lines = editableLines(resume);
  const used = new Set<number>();
  const result: Review[] = [];
  for (const [i, pair] of saved.entries()) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !pair.every(Number.isInteger)
    )
      return null;
    const [line, option] = pair;
    if (
      line < -1 ||
      line >= lines.length ||
      used.has(line) ||
      option < -2 ||
      option >= suggestions[i].rewritten_options.length ||
      (option >= 0 && line < 0)
    )
      return null;
    if (line >= 0) used.add(line);
    result.push({
      target: lines[line],
      status:
        option === -2 ? "rejected" : option === -1 ? "pending" : "accepted",
      selected: suggestions[i].rewritten_options[option],
    });
  }
  return result;
}
