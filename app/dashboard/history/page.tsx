import Link from "next/link";
import { ArrowUpRight, FileSearch, History } from "lucide-react";
import { getDashboardSession } from "../session";
import { scanDate, type ScanSummary } from "@/lib/history";

const size = 12;
export default async function HistoryPage({ searchParams }: {
  searchParams: Promise<{ job?: string; page?: string; view?: string }>;
}) {
  const { supabase, user } = await getDashboardSession();
  const params = await searchParams;
  const job = typeof params.job === "string" && /^[a-f0-9]{32}$/.test(params.job) ? params.job : "";
  const grouped = !job && params.view === "jobs";
  const page = /^\d{1,6}$/.test(params.page ?? "") ? Math.max(1, Number(params.page)) : 1;
  const start = (page - 1) * size;
  let query = supabase.from("scan_history")
    .select("id,created_at,job_key,job_title,ats_score,previous_score,scans_for_job")
    .eq("user_id", user.id);
  if (job) query = query.eq("job_key", job);
  if (grouped) query = query.eq("position", 1);
  const { data, error } = await query.order("created_at", { ascending: false })
    .order("id", { ascending: false }).range(start, start + size);
  const rows: ScanSummary[] = data ?? [];
  const base = "/dashboard/history";
  const href = (n: number) => base + "?page=" + n + (job ? "&job=" + job : grouped ? "&view=jobs" : "");

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Scan history</h1>
          <p className="mt-1 text-sm text-muted-foreground">Reopen a report or export a saved version without spending a scan.</p>
        </div>
        <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          <FileSearch className="size-4"/> New scan
        </Link>
      </div>
      <nav aria-label="History filters" className="flex flex-wrap gap-2 text-sm">
        {[[base, "All scans", !grouped && !job], [base + "?view=jobs", "By job", grouped]].map(([url, name, active]) => (
          <Link key={String(url)} href={String(url)} aria-current={active ? "page" : undefined}
            className={"rounded-full border px-4 py-2 " + (active ? "bg-foreground text-background" : "bg-card")}>{name}</Link>
        ))}
      </nav>
      {job && <p className="break-words text-sm font-medium">Match history · {rows[0]?.job_title ?? "Selected job"}</p>}
      <div className="divide-y rounded-2xl border bg-card shadow-sm">
        {error ? (
          <p role="alert" className="p-6">History is temporarily unavailable. <Link className="underline" href={href(page)}>Try again</Link></p>
        ) : rows.length === 0 ? (
          <div className="space-y-3 p-10 text-center">
            <History className="mx-auto size-7 text-muted-foreground" />
            <p>{page > 1 || job ? "No scans on this page." : "Your completed scans will appear here."}</p>
            <Link className="text-sm underline" href={page > 1 || job ? base : "/dashboard"}>{page > 1 || job ? "All scans" : "Analyze your first resume"}</Link>
          </div>
          ) : rows.slice(0, size).map(row => {
          const delta = row.previous_score === null ? null : row.ats_score - row.previous_score;
          return (
            <article key={row.id} className="flex items-center gap-3 p-4 sm:gap-5 sm:p-5">
              <div className="min-w-14 text-center">
                <strong className="block font-mono text-2xl">{row.ats_score}</strong>
                <span className="text-xs text-muted-foreground">/ 100</span>
              </div>
              <div className="min-w-0 flex-1">
                <Link href={base + "/" + row.id} prefetch={false} className="block break-words font-semibold hover:underline">
                  {row.job_title} <ArrowUpRight className="inline size-4"/>
                </Link>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <time dateTime={row.created_at}>{scanDate(row.created_at)}</time>
                  {delta !== null && <strong className={delta > 0 ? "text-approved" : delta < 0 ? "text-correction" : ""}>
                    {delta > 0 ? "+" : ""}{delta} pts vs previous
                  </strong>}
                  {!job && <Link className="underline" href={base + "?job=" + row.job_key}>
                    {row.scans_for_job} {row.scans_for_job === 1 ? "scan" : "scans"} for this job
                  </Link>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <nav aria-label="History pages" className="flex justify-between text-sm font-medium">
        {page > 1 && <Link href={href(page - 1)}>← Newer</Link>}
        {rows.length > size && <Link className="ml-auto" href={href(page + 1)}>Older →</Link>}
      </nav>
    </section>
  );
}