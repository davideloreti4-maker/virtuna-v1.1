"use client";

import { useEffect, useRef, useState } from "react";

import { planShows, waitForPlan } from "./open";

/** After the 25 s check, one quiet read this far apart until the webhook's plan lands (spec §3 "Slow webhook"). */
export const QUIET_MS = 10_000;

/**
 * Paid, and the plan not on this user yet (Whop's webhook writes it): the paywall's 25 s check (`waitForPlan`), then
 * one quiet read every `QUIET_MS` while `enabled`. `onLanded` each time a read shows the plan (the caller reads its
 * facts again and turns `enabled` off; should a read keep the old facts, the next check calls it again). `still`: the
 * 25 s passed without it. Never the price. Off (or gone), it leaves no timer behind; a new `onLanded` from the
 * caller's next render never restarts the wait.
 */
export function usePlanLanded(enabled: boolean, onLanded: () => void): { still: boolean } {
  const [still, setStill] = useState(false);
  const onLandedRef = useRef(onLanded);
  useEffect(() => {
    onLandedRef.current = onLanded;
  }, [onLanded]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const quietly = () => {
      timer = setTimeout(async () => {
        const shows = await planShows();
        if (!alive) return;
        if (shows) onLandedRef.current();
        quietly();
      }, QUIET_MS);
    };
    void waitForPlan(() => alive).then((shows) => {
      if (!alive) return;
      if (shows) onLandedRef.current();
      else setStill(true);
      quietly();
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled]);

  return { still };
}
