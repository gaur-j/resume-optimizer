"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackEvent } from "@/lib/analytics";
import { calendarReminder } from "@/lib/reminder";

export function Reminder({
  scanId,
  pending,
}: {
  scanId: string;
  pending: number;
}) {
  const [status, setStatus] = useState("");
  return (
    <details className="rounded-xl border bg-card px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium">
        <CalendarPlus className="mx-2 inline size-4" />
        {pending ? "Remind me to finish reviewing" : "Remind me to follow up"}
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        Save your version first to keep edits. Import the calendar file for a
        10-minute alert. It includes a sign-in link to this report and no resume
        text.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const start = new Date(
            String(new FormData(event.currentTarget).get("start")),
          );
          if (
            !Number.isFinite(start.getTime()) ||
            start.getTime() <= Date.now() + 600000
          ) {
            setStatus("Choose a time more than 10 minutes from now.");
            return;
          }

          const url = location.origin + "/dashboard/history/" + scanId;
          const text = calendarReminder(url, start, pending);
          const link = document.createElement("a");
          link.href = URL.createObjectURL(
            new Blob([text], { type: "text/calendar;charset=utf-8" }),
          );
          link.download = "resume-reminder.ics";
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 5000);
          trackEvent("reminder_download", {
            task: pending ? "review" : "follow_up",
          });
          setStatus(
            "Open the downloaded file and add the event to your calendar.",
          );
        }}
      >
        <label className="min-w-0 text-sm font-medium">
          Local date and time
          <Input
            className="mt-1 h-10"
            type="datetime-local"
            name="start"
            required
          />
        </label>
        <Button className="h-10" type="submit" variant="outline">
          Download reminder
        </Button>
      </form>
      <p role="status" className="mt-2 text-sm">
        {status}
      </p>
    </details>
  );
}
