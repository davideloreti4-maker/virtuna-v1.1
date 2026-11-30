"use client";

/**
 * use-guide — the guided first look's state (funnel spec 3.3), `GET /api/guide` under one key.
 *
 * `useGuide()` is the shared interface (master plan): `{ step, advance, dismiss }`. `useGuideDetails()`
 * adds what the shell's layer and the screens need: the whole read, `reach(step)` (raise to a screen's
 * step), `resume()`, `finish()` (5). Every change is optimistic and sent; a failed send is left for the
 * next read to correct (the guide is help, not a gate). A failed read is no guide: nothing is shown.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { track } from "@/lib/analytics/funnel-events";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import type { GuideRead } from "@/lib/guide/guide-read";
import { GUIDE_DONE, GUIDE_TOTAL, isGuideActive, type GuideStep } from "@/lib/guide/guide-steps";

export const GUIDE_KEY = ["guide"] as const;

type GuideAction = { action: "reach"; step: GuideStep } | { action: "dismiss" } | { action: "resume" };

async function readGuideApi(): Promise<GuideRead> {
  const res = await fetch("/api/guide");
  if (!res.ok) throw new Error(`guide read ${res.status}`);
  return (await res.json()) as GuideRead;
}

function send(body: GuideAction): void {
  void fetch("/api/guide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    /* the next read corrects it */
  });
}

function useGuideState() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: GUIDE_KEY, queryFn: readGuideApi, staleTime: 60_000, enabled: NEW_LOOK_ENABLED });
  const read = query.data ?? null;

  const patch = useCallback(
    (next: Partial<GuideRead>) => qc.setQueryData<GuideRead>(GUIDE_KEY, (cur) => (cur ? { ...cur, ...next } : cur)),
    [qc],
  );

  const reach = useCallback(
    (step: GuideStep) => {
      const cur = qc.getQueryData<GuideRead>(GUIDE_KEY);
      if (!cur || step < 1 || step <= cur.step) return;
      patch({ step });
      if (step <= GUIDE_TOTAL) track("guide_step", { step });
      send({ action: "reach", step });
    },
    [qc, patch],
  );

  const dismiss = useCallback(() => {
    patch({ dismissed: true });
    send({ action: "dismiss" });
  }, [patch]);

  const resume = useCallback(() => {
    patch({ dismissed: false });
    send({ action: "resume" });
  }, [patch]);

  return { qc, read, reach, dismiss, resume };
}

export function useGuide(): { step: GuideStep; advance(): void; dismiss(): void } {
  const { qc, read, reach, dismiss } = useGuideState();
  const advance = useCallback(() => {
    const cur = qc.getQueryData<GuideRead>(GUIDE_KEY);
    if (cur && cur.step >= 1 && cur.step <= GUIDE_TOTAL) reach((cur.step + 1) as GuideStep);
  }, [qc, reach]);
  return { step: read?.step ?? 0, advance, dismiss };
}

export function useGuideDetails() {
  const { read, reach, dismiss, resume } = useGuideState();
  const finish = useCallback(() => reach(GUIDE_DONE), [reach]);
  return { read, active: isGuideActive(read), reach, dismiss, resume, finish };
}
