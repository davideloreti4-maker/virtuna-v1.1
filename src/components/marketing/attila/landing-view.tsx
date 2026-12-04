"use client";

import { useEffect, useRef } from "react";
import { track, type FunnelPayload } from "@/lib/analytics/funnel-events";

/**
 * Emits `landing_view` once when the landing at / is seen, with `ref` and `src` from the address (a key the address
 * does not carry is left out). A client island so the landing stays a server component; `/go` and `/trial` redirect
 * here keeping their query, so their visitors are counted by this one event.
 *
 * Guarded against StrictMode's double effect, as `FunnelView` is: this is the top of the funnel, counted twice it
 * halves every rate under it.
 */
export function LandingView() {
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    const query = new URLSearchParams(window.location.search);
    const payload: FunnelPayload = {};
    const ref = query.get("ref");
    const src = query.get("src");
    if (ref) payload.ref = ref;
    if (src) payload.src = src;
    track("landing_view", payload);
  }, []);

  return null;
}
