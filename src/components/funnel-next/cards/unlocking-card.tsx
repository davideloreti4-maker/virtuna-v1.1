"use client";

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { usePlanLanded } from "@/lib/paywall/use-plan-landed";

import { CardTitle } from "./card-title";

export { QUIET_MS } from "@/lib/paywall/use-plan-landed";

const w = FUNNEL_WORDS.unlocking;

/**
 * Paid, and the plan not on this user yet: the plan wait (`usePlanLanded`: the paywall's 25 s check, then a single
 * read every `QUIET_MS` while the card is up), and its card: the title, then one quiet sentence once the 25 s passed.
 * `onLanded` (the facts read again) once the plan shows; the card leaves when the facts say so. Never the price. The
 * sentence's line is always in the card, a polite live region, empty until it speaks. Gone, the card leaves no timer
 * of its own behind.
 */
export function UnlockingCard({ onLanded }: { onLanded(): void }) {
  const { still } = usePlanLanded(true, onLanded);
  return (
    <div className="flex flex-col gap-3">
      <CardTitle>{w.title}</CardTitle>
      <p role="status" data-unlocking-still="" className={still ? "text-ui text-foreground-secondary" : "sr-only"}>
        {still ? w.still : ""}
      </p>
    </div>
  );
}
