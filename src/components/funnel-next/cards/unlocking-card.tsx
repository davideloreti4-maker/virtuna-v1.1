"use client";

import { useEffect, useRef, useState } from "react";

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { waitForPlan } from "@/lib/paywall/open";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.unlocking;

/** After the 25 s check, quiet re-checks this far apart until the webhook's plan lands (spec §3 "Slow webhook"). */
const QUIET_MS = 10_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Paid, and the plan not on this user yet (Whop's webhook writes it): the paywall's 25 s check (`waitForPlan`), then
 * one quiet sentence and a check every `QUIET_MS` while the card is up. `onLanded` (the facts read again) once the
 * plan shows; the card leaves when the facts say so, and should a read keep the old facts, the next check calls it
 * again. Never the price. The sentence's line is always in the card, a polite live region, empty until it speaks.
 */
export function UnlockingCard({ onLanded }: { onLanded(): void }) {
  const [still, setStill] = useState(false);
  // The latest callback: a new one from the page's next render never restarts the wait.
  const onLandedRef = useRef(onLanded);
  useEffect(() => {
    onLandedRef.current = onLanded;
  }, [onLanded]);

  useEffect(() => {
    let alive = true;
    const wanted = () => alive;
    void (async () => {
      while (alive) {
        const shows = await waitForPlan(wanted);
        if (!alive) return;
        if (shows) onLandedRef.current();
        else setStill(true);
        await sleep(QUIET_MS);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <CardTitle>{w.title}</CardTitle>
      <p role="status" data-unlocking-still="" className={still ? "text-ui text-foreground-secondary" : "sr-only"}>
        {still ? w.still : ""}
      </p>
    </div>
  );
}
