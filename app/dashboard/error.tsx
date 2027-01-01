"use client";

import { Button } from "@/components/ui/button";

export default function DashboardError({ retry }: { retry: () => void }) {
  return (
    <section role="alert" className="rounded-2xl border bg-card p-6">
      <h2 className="text-lg font-semibold">We couldn’t display your dashboard.</h2>
      <p className="my-3 text-sm text-muted-foreground">
        Reload the dashboard to try again. This won’t start a new scan.
      </p>
      <Button onClick={() => retry()}>Reload dashboard</Button>
    </section>
  );
}