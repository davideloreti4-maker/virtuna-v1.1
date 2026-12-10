"use client";

import { useEffect, useRef, useState } from "react";

import { planShows, waitForPlan } from "./open";

/** After the 25 s check, one quiet read this far apart until the webhook's plan lands (spec §3 "Slow webhook"). */
export const QUIET_MS = 10_000;

/**
 * Paid, and the plan not on this user yet (Whop's webhook writes it): the paywall's 25 s check (`waitForPlan`), then
 * one quiet read every `QUIET_MS` while `enabled`. `onLanded` each time a read shows the plan (the caller reads its
 * facts again and turns `enabled` off; should a read keep the old facts, the next check calls it again). `still`: the
 * 25 s passed without it. Never the price. Off (or gone), it leaves no timer and no listener behind; a new `onLanded`
 * from the caller's next render never restarts the wait.
 *
 * The quiet reads wait while the tab is hidden (`document.hidden`): a quiet read due then is not made, and the tab
 * shown again (`visibilitychange`) reads at once and goes on every `QUIET_MS`. The 25 s check runs either way.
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
    /** A quiet read came due while the tab was hidden: the next one is the tab's return. */
    let paused = false;
    const read = async () => {
      if (document.hidden) {
        paused = true;
        return;
      }
      const shows = await planShows();
      if (!alive) return;
      if (shows) onLandedRef.current();
      quietly();
    };
    const quietly = () => {
      timer = setTimeout(() => void read(), QUIET_MS);
    };
    const onVisibility = () => {
      if (!alive || !paused || document.hidden) return;
      paused = false;
      void read();
    };
    document.addEventListener("visibilitychange", onVisibility);
    void waitForPlan(() => alive).then((shows) => {
      if (!alive) return;
      if (shows) onLandedRef.current();
      else setStill(true);
      quietly();
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled]);

  return { still };
}
