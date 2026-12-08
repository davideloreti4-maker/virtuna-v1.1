"use client";

import { useEffect, useState } from "react";

import { focusOnMount } from "@/components/funnel-next/cards/card-title";
import { Button } from "@/components/ui/button";

/** The funnel's reveal (spec 2026-12-07 handle-first, §1 screen 5): the one action, its price in its words. */
export interface AudienceLock {
  /** `lockedAction(isOwn)`: the own path's latest post or the creator path's first video, and the price. */
  action: string;
  /** "The payment didn't go through. Nothing was charged." after a failed or canceled Whop return; else null. */
  notice: string | null;
  /** Opens Whop's checkout. */
  onUnlock(): void;
}

/** How the audience page is locked: with its card, or `"pending"`, before the funnel has read which card (the
 *  server's first frame for a funnel visitor): blurred and inert the same, no card yet. */
export type PageLock = AudienceLock | "pending";

/** A live region speaks a change, not what it held as it appeared: the notice's words land this long after it
 *  (as on the funnel's cards). */
const NOTICE_AFTER_MS = 100;

/**
 * The one card under the ring while the page is locked, in place of the page's main buttons. Its action takes the
 * focus as it mounts (as every funnel card's lead does), so the keyboard and a screen reader start on it. The
 * notice's line is always there, a polite live region, empty when there is nothing to say. The words can run to two
 * lines on a phone: the button grows with them (the pay-first card's).
 */
export function LockedCard({ lock }: { lock: AudienceLock }) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setSaid(lock.notice), NOTICE_AFTER_MS);
    return () => clearTimeout(t);
  }, [lock.notice]);
  return (
    <div data-locked-card="" className="mt-5 flex w-full max-w-[400px] flex-col gap-3 px-5">
      <p role="status" className={said ? "text-center text-ui text-foreground-secondary" : "sr-only"}>
        {said ?? ""}
      </p>
      <Button ref={focusOnMount} type="button" variant="primary" size="xl" className="h-auto w-full py-3 text-center" onClick={lock.onUnlock}>
        {lock.action}
      </Button>
    </div>
  );
}
