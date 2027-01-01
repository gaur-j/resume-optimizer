import { Loader2 } from "lucide-react";

export function AnalysisProgress() {
  return (
    <section
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm"
    >
      <Loader2
        className="mt-1 h-5 w-5 shrink-0 motion-safe:animate-spin text-primary"
        aria-hidden="true"
      />
      <div>
        <h2 className="font-semibold text-foreground">Analyzing your resume</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          We’re checking your match and preparing suggestions. Keep this tab
          open until your report appears.
        </p>
      </div>
    </section>
  );
}
