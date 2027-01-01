import { notFound } from "next/navigation";
import { scanIdPattern } from "@/lib/history";
import DashboardClient from "./DashboardClient";
import { getDashboardSession } from "./session";

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ fromScan?: string }>;
}) {
  const { supabase, user } = await getDashboardSession();
  const { data, error } = await supabase
    .from("users")
    .select("scan_credits,invite_code")
    .eq("id", user.id)
    .single();

  const { fromScan } = await searchParams;
  let job;
  if (fromScan) {
    if (typeof fromScan !== "string" || !scanIdPattern.test(fromScan)) notFound();
    const { data: source } = await supabase.from("scans").select("jd_text,title:result_json->>job_title")
      .eq("user_id", user.id).eq("id", fromScan).not("result_json", "is", null).maybeSingle();
    if (!source) notFound();
    job = { title: source.title ?? "", description: source.jd_text };
   
  }

  // A missing balance must never trigger the purchase prompt.
  return <DashboardClient key={fromScan ?? "new"} job={job} inviteCode={data?.invite_code} initialCredits={error ? null : data?.scan_credits ?? null} />;
}
