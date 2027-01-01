// lib/suggestion-access.ts
//
// What a user is told about suggestions that are hidden by their plan.
// Pure and framework-free so it can be tested; SuggestedChanges only renders it.
//
// The server decides how many suggestions are visible (see /api/analyze).
// This file only decides the WORDS and the button, from numbers the server sent.

import { getSubscriptionTier } from "@/lib/plan";

export type UpgradeAction = "buy_credits" | "upgrade_pro" | null;

export interface SuggestionAccess {
  /** Additional lines eligible for rewriting beyond this plan. */
  hiddenCount: number;
  /** Small label next to the heading, or null when nothing is hidden. */
  badge: string | null;
  /** Upgrade box text, or null when there is nothing to upgrade for. */
  teaserTitle: string | null;
  teaserBody: string | null;
  buttonLabel: string | null;
  action: UpgradeAction;
}

export function getSuggestionAccess(input: {
  visibleCount: number;
  total: number;
  suggestionLimit: number;
  subscriptionPlan?: string | null;
}): SuggestionAccess {
  const hiddenCount = Math.max(0, input.total - input.visibleCount);
  const none: SuggestionAccess = {
    hiddenCount,
    badge: null,
    teaserTitle: null,
    teaserBody: null,
    buttonLabel: null,
    action: null,
  };
  if (hiddenCount === 0) return none;

  const tier = getSubscriptionTier(input.subscriptionPlan);
  const shown = `Showing ${input.visibleCount} of ${input.total} eligible lines.`;
  const title = `${hiddenCount} more rewrite${hiddenCount === 1 ? "" : "s"} available`;

  if (tier?.plan === "pro") {
    // Pro shows everything; if something is still hidden there is no higher plan.
    return { ...none, badge: `${tier.label} plan` };
  }

  if (tier?.plan === "base") {
    return {
      hiddenCount,
      badge: `${tier.label} plan`,
      teaserTitle: title,
      teaserBody: `${shown} The Base plan shows ${tier.suggestionLimit} per scan. Pro shows every rewrite.`,
      buttonLabel: "Upgrade to Pro →",
      action: "upgrade_pro",
    };
  }

  return {
    hiddenCount,
    badge: input.suggestionLimit <= 3 ? "Free plan" : "Credit pack",
    teaserTitle: title,
    teaserBody: `${shown} Larger packs can include more rewrites on your next scan.`,
    buttonLabel: "View scan packs →",
    action: "buy_credits",
  };
}
