import Link from "next/link";
import { notFound } from "next/navigation";
import { ResultsPanel } from "@/components/dashboard/ResultsPanel";
import { keywordProgress, readReport, scanDate, scanIdPattern } from "@/lib/history";
import { getSuggestionLimit, isSubscriber } from "@/lib/plan";
import { getDashboardSession } from "../../session";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getDashboardSession();
  const { id } = await params;
  if (!scanIdPattern.test(id)) notFound();
  const [summary, scan, account] = await Promise.all([
    supabase.from("scan_history").select("job_title,created_at,job_key,previous_id,previous_score")
      .eq("user_id", user.id).eq("id", id).maybeSingle(),
    supabase.from("scans").select("result_json").eq("user_id", user.id).eq("id", id).maybeSingle(),
    supabase.from("users").select("subscription_status,subscription_plan,total_paid_scans")
      .eq("id", user.id).single(),
  ]);
  if (summary.error || scan.error || account.error) throw new Error("Unable to load saved report");
  const row = summary.data;
  if (!row || !scan.data?.result_json) notFound();
  const plan = isSubscriber(account.data) ? account.data.subscription_plan : null;
  const limit = getSuggestionLimit(account.data.total_paid_scans, isSubscriber(account.data), plan);
  const report = readReport(scan.data.result_json, limit);
  const previous = row.previous_id ? await supabase.from("scans")
    .select("missing:result_json->ats_analysis->missing_keywords")
    .eq("id", row.previous_id).eq("user_id", user.id).maybeSingle() : null;
  const missing = previous?.data?.missing;
  const progress = report && Array.isArray(missing)
    ? keywordProgress(missing.filter((v): v is string => typeof v === "string"), report.atsAnalysis)
    : null;
  const delta = (report?.atsAnalysis.overall_score ?? 0) - row.previous_score;

    return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href="/dashboard/history" className="text-sm underline">← Scan history</Link>
      <div className="space-y-3 rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{scanDate(row.created_at)}</p>
            <h1 className="mt-1 break-words text-xl font-semibold">{row.job_title}</h1>
          </div>
          <Link href={"/dashboard?fromScan=" + id} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
            Reuse job description
          </Link>
        </div>
        {report && row.previous_id ? (
          <div className="space-y-2 border-t pt-3 text-sm">
            <p className="font-semibold">Match trend · {row.previous_score} → {report.atsAnalysis.overall_score} ({delta > 0 ? "+" : ""}{delta} points)</p>
            {progress && <>
              <p className="break-words"><strong>Newly matched</strong> · {progress.resolved.join(", ") || "None confirmed"}</p>
              <p className="break-words"><strong>Still missing</strong> · {progress.remaining.join(", ") || "None detected"}</p>
            </>}
            <Link className="inline-block underline" href={"/dashboard/history/" + row.previous_id}>Compare previous scan</Link>
          </div>
        ) : <p className="text-sm text-muted-foreground">Scan another resume against this description to see your progress.</p>}
        <Link href={"/dashboard/history?job=" + row.job_key} className="block text-sm underline">All scans for this job</Link>
      </div>
      {report ? <ResultsPanel key={id} scanId={id} previousScore={row.previous_score ?? undefined}
        {...report} suggestionLimit={limit} subscriptionPlan={plan} /> :
        <p role="alert">This saved report uses an unsupported format. You can still reuse its job description.</p>}
    </div>
  );
}
