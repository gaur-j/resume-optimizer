import type {
  ResumeTemplateStyle,
  ResumeTemplateWithLockState,
} from "./types";

/**
 * Every template a user can pick. Free-tier templates are the two chosen
 * for maximum ATS-parsing reliability (plain single-column text, no color,
 * no visual flourish) per the gating rule - subscribers unlock the rest.
 *
 * To add a template: add one entry here. Nothing else needs to change -
 * the API route, the picker UI, and the gating logic all read from this
 * array rather than any hardcoded list or count.
 */
export const RESUME_TEMPLATES: ResumeTemplateStyle[] = [
  {
    id: "classic",
    name: "Classic",
    description: "Clean single-column layout with subtle section dividers.",
    tier: "free",
    font: "helvetica",
    accentColor: null,
    showDividers: true,
    spacingScale: 1,
    uppercaseHeadings: true,
  },
  {
    id: "ats-minimal",
    name: "ATS Minimal",
    description:
      "The plainest possible layout - no dividers, tightest spacing. Built for maximum ATS-parsing reliability.",
    tier: "free",
    font: "helvetica",
    accentColor: null,
    showDividers: false,
    spacingScale: 0.92,
    uppercaseHeadings: true,
  },
  {
    id: "modern-accent",
    name: "Modern Accent",
    description:
      "Classic layout with a subtle navy-blue accent on section headings and dividers.",
    tier: "paid",
    font: "helvetica",
    accentColor: [0.11, 0.32, 0.63],
    showDividers: true,
    spacingScale: 1,
    uppercaseHeadings: false,
  },
  {
    id: "traditional-serif",
    name: "Traditional Serif",
    description: "A formal serif typeface for traditional industries.",
    tier: "paid",
    font: "times",
    accentColor: null,
    showDividers: true,
    spacingScale: 1.05,
    uppercaseHeadings: false,
  },
  {
    id: "executive-serif",
    name: "Executive Serif",
    description:
      "Centered header with formal serif typography, charcoal-navy accents, and crisp dividers.",
    tier: "paid",
    font: "times",
    accentColor: [0.14, 0.19, 0.28],
    showDividers: true,
    spacingScale: 1.04,
    uppercaseHeadings: true,
    headerAlign: "center",
    dividerThickness: 0.85,
  },
  {
    id: "emerald-modern",
    name: "Emerald Modern",
    description:
      "Contemporary sans-serif layout with refined forest-emerald accents and balanced whitespace.",
    tier: "paid",
    font: "helvetica",
    accentColor: [0.06, 0.42, 0.32],
    showDividers: true,
    spacingScale: 1.04,
    uppercaseHeadings: false,
    dividerThickness: 0.75,
  },
  {
    id: "burgundy-academic",
    name: "Burgundy Academic",
    description:
      "Centered editorial serif style with deep burgundy headings for research, legal, and academic CVs.",
    tier: "paid",
    font: "times",
    accentColor: [0.48, 0.11, 0.18],
    showDividers: true,
    spacingScale: 1.08,
    uppercaseHeadings: false,
    headerAlign: "center",
    dividerThickness: 0.6,
  },
  {
    id: "slate-minimal",
    name: "Slate Minimal",
    description:
      "Clean, divider-free modern layout with cool slate-blue uppercase headings.",
    tier: "paid",
    font: "helvetica",
    accentColor: [0.24, 0.31, 0.4],
    showDividers: false,
    spacingScale: 0.98,
    uppercaseHeadings: true,
  },
  {
    id: "compact-pro",
    name: "Compact Pro",
    description:
      "High-density single-page layout with indigo accents, ideal for experienced candidates.",
    tier: "paid",
    font: "helvetica",
    accentColor: [0.22, 0.24, 0.56],
    showDividers: true,
    spacingScale: 0.9,
    uppercaseHeadings: true,
    dividerThickness: 0.5,
  },
  {
    id: "tech-clean",
    name: "Tech Clean",
    description:
      "Sharp sans-serif template with teal-blue headings tailored for engineering and product roles.",
    tier: "paid",
    font: "helvetica",
    accentColor: [0.08, 0.4, 0.55],
    showDividers: true,
    spacingScale: 1,
    uppercaseHeadings: true,
    dividerThickness: 0.7,
  },
];

const DEFAULT_TEMPLATE_ID = "classic";

export function getTemplate(
  id: string | null | undefined
): ResumeTemplateStyle {
  return (
    RESUME_TEMPLATES.find((t) => t.id === id) ??
    // Falls back to the default rather than throwing: a stale/unknown
    // templateId (e.g. an old bookmark, or a template later removed)
    // should still produce a resume, not a 500.
    (RESUME_TEMPLATES.find(
      (t) => t.id === DEFAULT_TEMPLATE_ID
    ) as ResumeTemplateStyle)
  );
}

/** For the dashboard picker UI: every template, marked locked/unlocked. */
export function getTemplatesForUser(
  isSubscriber: boolean
): ResumeTemplateWithLockState[] {
  return RESUME_TEMPLATES.map((t) => ({
    ...t,
    locked: t.tier === "paid" && !isSubscriber,
  }));
}
