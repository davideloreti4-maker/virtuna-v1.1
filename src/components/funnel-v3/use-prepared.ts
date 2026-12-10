"use client";

import { loadWhop } from "@whop/elements";
import { useCallback, useEffect, useRef, useState } from "react";

import { funnelSessionId } from "@/lib/analytics/funnel-sink";
import { ensureAnonymousSession, type AnonymousSessionResult } from "@/lib/auth/anonymous";
import { writeV3Answers, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";
import type { PaidPlanId } from "@/lib/pricing";

type State = "idle" | "pending" | "ready" | "failed";
/** Where a session that already pays goes when the checkout route refuses it a second plan (409). */
const PAYING_HOME = "/home";
export type PreparedCheckout = { id: string; trialApplied: boolean; planId: PaidPlanId };

/**
 * What runs behind the pre-pay screens (spec part 1, "Prepared behind the screens"): the anonymous session (a tap
 * starts it; ~3 s measured), the lead writes (queued until the session exists, sent in order), and the Whop checkout
 * session (once per visit, on the locked screen; a session that already pays is sent to Home instead). Nothing here
 * runs on page load.
 *
 * The session's user owns the answers kept in this browser: when it resolves, they are tagged with that user, and
 * answers kept for another user (a shared browser) are dropped. `onAnswers` gets what is kept then, so the flow shows
 * it; with no working store, the flow's `answers` are what is tagged. `ensureAnonymousSession` reuses a session that
 * exists (a signed-in member keeps theirs).
 */
export function usePrepared(answers: FunnelV3Answers, onAnswers?: (answers: FunnelV3Answers) => void) {
  const [session, setSession] = useState<State>("idle");
  const [checkoutState, setCheckoutState] = useState<State>("idle");
  const [checkout, setCheckout] = useState<PreparedCheckout | null>(null);
  const sessionRun = useRef<Promise<boolean> | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const checkoutRun = useRef<Promise<PreparedCheckout | null> | null>(null);
  // Counts the preparations: a renewed one replaces any still in flight, whose answer is then let go.
  const checkoutGen = useRef(0);
  const whopLoaded = useRef(false);
  const onAnswersRef = useRef(onAnswers);
  const answersRef = useRef(answers);
  useEffect(() => {
    onAnswersRef.current = onAnswers;
    answersRef.current = answers;
  });

  /** The visit's one session run; a failed run is forgotten, so the next caller asks again. */
  const startSession = useCallback((): Promise<boolean> => {
    sessionRun.current ??= (async () => {
      setSession("pending");
      const r: AnonymousSessionResult = await ensureAnonymousSession().catch((e: unknown) => ({ ok: false as const, error: String(e) }));
      if (!r.ok) {
        console.error("[funnel-v3] session not made", r.error);
        sessionRun.current = null;
        setSession("failed");
        return false;
      }
      onAnswersRef.current?.(writeV3Answers(browserStorage("local"), { userId: r.userId }, answersRef.current));
      setSession("ready");
      return true;
    })();
    return sessionRun.current;
  }, []);

  const ensureSession = useCallback(() => void startSession(), [startSession]);
  /** After a failed session: asks again (a run in flight or done is reused, never doubled). */
  const retry = ensureSession;

  const writeLead = useCallback(
    (patch: Record<string, unknown>) => {
      const body = JSON.stringify({ ...patch, funnelSessionId: funnelSessionId() });
      writes.current = writes.current
        .then(async () => {
          if (!(await startSession())) {
            console.error("[funnel-v3] lead not written: no session");
            return;
          }
          const res = await fetch("/api/funnel/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => null);
          if (!res?.ok) console.error("[funnel-v3] lead not written", res?.status ?? "network");
        })
        // One write gone wrong never stops the ones queued after it.
        .catch((e: unknown) => console.error("[funnel-v3] lead not written", e));
    },
    [startSession],
  );

  const prepareCheckout = useCallback((): Promise<PreparedCheckout | null> => {
    // Whop's script, loaded once with the first preparation: the checkout sheet's `loadWhop` then gets the loaded one.
    if (!whopLoaded.current) {
      whopLoaded.current = true;
      try {
        Promise.resolve(loadWhop()).catch((e: unknown) => console.warn("[funnel-v3] Whop's script not preloaded", e));
      } catch (e) {
        console.warn("[funnel-v3] Whop's script not preloaded", e);
      }
    }
    checkoutRun.current ??= (async () => {
      const gen = ++checkoutGen.current;
      const current = () => gen === checkoutGen.current;
      setCheckoutState("pending");
      const planId = readPickedPlan(browserStorage("local"))?.plan ?? "starter";
      const res = (await startSession())
        ? await fetch("/api/whop/checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ planId, trial: true, funnel: "v3" }),
          }).catch(() => null)
        : null;
      if (res?.status === 409) {
        // `already_paying`: this session pays (Back from Home after paying, or another tab paid). No second plan: Home,
        // in this page's place in the history. The page is leaving, so the preparation never settles and no screen
        // draws the failed sentence meanwhile.
        window.location.replace(PAYING_HOME);
        return new Promise<never>(() => {});
      }
      const data = res?.ok ? ((await res.json().catch(() => null)) as { checkoutConfigId?: unknown; trialApplied?: unknown } | null) : null;
      if (!current()) return null;
      if (typeof data?.checkoutConfigId !== "string" || !data.checkoutConfigId) {
        console.error("[funnel-v3] checkout not prepared", res ? res.status : "no session or network");
        checkoutRun.current = null;
        setCheckoutState("failed");
        return null;
      }
      const prepared: PreparedCheckout = { id: data.checkoutConfigId, trialApplied: data.trialApplied === true, planId };
      setCheckout(prepared);
      setCheckoutState("ready");
      return prepared;
    })();
    return checkoutRun.current;
  }, [startSession]);

  /** Whop refused the prepared session when it mounted: one new one. */
  const renewCheckout = useCallback((): Promise<PreparedCheckout | null> => {
    checkoutRun.current = null;
    setCheckout(null);
    return prepareCheckout();
  }, [prepareCheckout]);

  return { session, checkout, checkoutState, ensureSession, writeLead, prepareCheckout, renewCheckout, retry };
}
