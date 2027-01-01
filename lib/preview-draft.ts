import { MAX_JD_CHARS, MAX_RESUME_CHARS } from "./limits";

const KEY = "resume-preview-v1";
const LIFETIME = 15 * 60 * 1000;

export type PreviewDraft = { resumeText: string; jobDescription: string };

export function savePreview(draft: PreviewDraft | null) {
  try {
    sessionStorage.removeItem(KEY);
    if (draft) {
      const expires = Date.now() + LIFETIME;
      sessionStorage.setItem(KEY, JSON.stringify({ ...draft, expires }));
      // A later draft may replace this one before the timer fires.
      window.setTimeout(readPreview, LIFETIME);
    }
    return true;
  } catch {
    return false;
  }
}

export function readPreview(): (PreviewDraft & { expires: number }) | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (
      typeof draft?.expires === "number" &&
      draft.expires > Date.now() &&
      typeof draft.resumeText === "string" &&
      draft.resumeText.length <= MAX_RESUME_CHARS &&
      typeof draft.jobDescription === "string" &&
      draft.jobDescription.length <= MAX_JD_CHARS
    )
      return draft;
  } catch {
    // Storage can be blocked, or a previous draft could be malformed.
  }
  savePreview(null);
  return null;
}
