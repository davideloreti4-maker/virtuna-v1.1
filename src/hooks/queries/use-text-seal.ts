"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PopulationAggregate } from "@/lib/audience/population";
import { reportSession401 } from "@/lib/auth/session-expired";
import type { HookProof } from "@/lib/tools/blocks";

/** The endpoint's body (`GET /api/threads/[id]/seals/[key]`). */
export interface TextSeal {
  text: string;
  at: string;
  population: PopulationAggregate;
  /** The thread is open: only then can "Script this one" run in it (archived → no button). */
  open: boolean;
  /** The video the line was built on (spec 2026-12-07 §2.3), from the thread's own cards; null when none holds it. Absent from an older server. */
  source?: HookProof | null;
}

/** Not there, or not the viewer's: the endpoint says 404 for both. Asked once, never again. */
class SealMissing extends Error {}

/**
 * Signed out (401), which on this page is usually for a moment only: the page is behind the (app)
 * layout's sign-in, and a session refreshing as it opens refuses every read in that instant (seen
 * 2026-12-04: the seal, /api/subscription, /api/profile and /api/guide all 401 at once, then 200).
 */
class SignedOut extends Error {}

/**
 * One text simulation's stored result, for `/simulation/hook/[threadId]/[key]`. A seal never changes once
 * written (`staleTime: Infinity`). A missing one says so at once. A 401 is asked twice more (about 1 s,
 * then 2 s), and one that stays is the app's signed-out dialog, never "isn't here": the simulation is
 * there, the session is not. Any other failure is asked once more, then shown as not here (the page has
 * no other state for it).
 */
export function useTextSeal(threadId: string, key: string): { seal: TextSeal | undefined; notFound: boolean } {
  const query = useQuery({
    queryKey: ["text-seal", threadId, key] as const,
    queryFn: async (): Promise<TextSeal> => {
      const res = await fetch(`/api/threads/${encodeURIComponent(threadId)}/seals/${encodeURIComponent(key)}`);
      if (res.status === 404) throw new SealMissing("404");
      if (res.status === 401) throw new SignedOut("401");
      if (!res.ok) throw new Error(`text seal: ${res.status}`);
      return (await res.json()) as TextSeal;
    },
    retry: (failures, error) => !(error instanceof SealMissing) && failures < (error instanceof SignedOut ? 2 : 1),
    staleTime: Infinity,
  });
  const signedOut = query.isError && query.error instanceof SignedOut;
  useEffect(() => {
    if (signedOut) reportSession401(401);
  }, [signedOut]);
  return { seal: query.data, notFound: query.isError && query.data === undefined && !signedOut };
}
