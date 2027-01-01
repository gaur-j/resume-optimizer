"use client";

import { useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";

export function InviteCard({ code }: { code: string }) {
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = location.origin + "/invite/" + code;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      trackEvent("invite_link_copied");
    } catch {
      setLink(url);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Gift className="size-4 text-primary" /> Give a scan, get a scan
      </h2>
      <p className="text-sm text-muted-foreground">
        Invite a new user. When they sign up and finish their first full scan in
        this browser within 7 days, you each get one bonus scan.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={copy}>
        {copied ? "Invite link copied" : "Copy invite link"}
      </Button>
      {link && (
        <input
          aria-label="Copy this invite link"
          className="w-full rounded border p-2 text-sm"
          value={link}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      )}
    </section>
  );
}
