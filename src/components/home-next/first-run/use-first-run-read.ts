"use client";

import { useQuery } from "@tanstack/react-query";

import { pollMsOf } from "@/lib/funnel-v3/first-run-state";
import type { FirstRunRead } from "@/lib/funnel-v3/first-run-types";
import { browserStorage } from "@/lib/onboarding/browser-storage";

export const FIRST_RUN_KEY = ["funnel", "first-run"] as const;

const PAID_KEY = "attila.firstRun.paidReturn";

/**
 * This tab came back from paying (`/home?funnel=paid`, not a failed or canceled return): kept for the tab, so a reload
 * or another page still asks with `paid=1` ("Starting your trial…" while Whop's webhook is on its way). Browser only.
 */
export function notePaidReturn(): boolean {
  if (typeof window === "undefined") return false;
  const store = browserStorage("session");
  const params = new URLSearchParams(window.location.search);
  const status = params.get("status");
  try {
    if (params.get("funnel") === "paid" && status !== "failed" && status !== "canceled") store?.setItem(PAID_KEY, "1");
    return store?.getItem(PAID_KEY) === "1";
  } catch {
    return false;
  }
}

/** GET /api/funnel/first-run, polled by `pollMsOf` (3 s building, 10 s while the Test runs), never in the background. */
export function useFirstRunRead(enabled: boolean, paidReturn: boolean) {
  return useQuery({
    queryKey: FIRST_RUN_KEY,
    enabled,
    queryFn: async (): Promise<FirstRunRead> => {
      // The path stays one literal so the 401 guard (session-401-coverage.test.ts) can resolve it to its route.
      const res = await fetch("/api/funnel/first-run" + (paidReturn ? "?paid=1" : ""), { cache: "no-store" });
      if (!res.ok) throw new Error(`first-run read ${res.status}`);
      return (await res.json()) as FirstRunRead;
    },
    refetchInterval: (q) => pollMsOf(q.state.data),
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
}
