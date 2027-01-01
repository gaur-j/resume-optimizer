"use client";

import { useSearchParams } from "next/navigation";

export function InviteNotice() {
  const query = useSearchParams();
  return query.get("invited") === "1" ? (
    <p className="bg-primary/10 px-4 py-3 text-center text-sm font-medium">
      Invited by a friend? Create a new account and run your first full scan in
      this browser within 7 days to earn a bonus scan each.
    </p>
  ) : null;
}
