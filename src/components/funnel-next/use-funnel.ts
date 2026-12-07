"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { answersFor, clearAnswers, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { funnelAudienceOf, funnelStep, type FunnelAnswers, type FunnelView, type WhopStatus } from "@/lib/funnel-next/step";
import { addressWithoutReturn, whopReturnOf } from "@/lib/funnel-next/whop-return";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { createClient } from "@/lib/supabase/client";

/** How often the stage is re-derived with a fresh clock (a build or a Test past its resume window). */
const TICK_MS = 15_000;

/** A 503 from the state route (a read failed) or no answer is "ask again": these waits, then the facts as they were. */
export const FACTS_RETRY_MS = [1_000, 3_000] as const;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A payment recorded here. Paid first (no audience yet): the time of a build tried before it goes, so the build
 *  runs once the plan lands. */
function paidPatch(answers: FunnelAnswers, audience: ServerFacts["audience"], at: number): FunnelAnswers {
  return funnelAudienceOf({ audience, answers }) ? { paidAt: at } : { paidAt: at, buildStartedAt: undefined };
}

/**
 * The funnel's state on a page: the server's facts (read again on `refresh`), the answers kept in this browser
 * (another user's are cleared; every write carries the facts' user), and Whop's return, read once. A succeeded
 * return keeps `paidAt`, so a reload before the webhook lands never shows the price again; a failed or canceled
 * one shows the notice once.
 */
export function useFunnel(first: ServerFacts) {
  const [facts, setFacts] = useState(first);
  const [answers, setAnswers] = useState<FunnelAnswers | null>(null);
  const [returned, setReturned] = useState<WhopStatus | null>(null);
  // The build route answered 402: whatever the facts say next (a peek that fails open), this visitor pays first.
  const [payFirst, setPayFirst] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // The facts every write and read-again starts from (state lags a render behind a callback).
  const latest = useRef(first);
  const reading = useRef<Promise<void> | null>(null);

  const keep = useCallback((next: ServerFacts) => {
    latest.current = next;
    setFacts(next);
  }, []);

  useEffect(() => {
    const store = browserStorage("local");
    const read = store ? readAnswers(store) : {};
    let kept = answersFor(read, first.userId);
    if (store && kept !== read) clearAnswers(store);
    const back = whopReturnOf(new URLSearchParams(window.location.search));
    if (back.status === "succeeded") {
      const patch = { ...paidPatch(kept, first.audience, Date.now()), userId: first.userId };
      kept = store ? writeAnswers(store, patch) : { ...kept, ...patch };
    }
    // The kept answers live in this browser only: read once mounted (the server draws no card).
    setAnswers(kept);
    if (back.status) {
      setReturned(back.status);
      window.history.replaceState(null, "", addressWithoutReturn(new URL(window.location.href)));
    }
  }, [first]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(t);
  }, []);

  /** Writes a patch for the facts' user (another user's kept answers then start clean: two tabs, two accounts). */
  const answer = useCallback((patch: FunnelAnswers) => {
    const store = browserStorage("local");
    const full = { ...patch, userId: latest.current.userId };
    const next = store ? writeAnswers(store, full) : null;
    setAnswers((a) => next ?? { ...a, ...full });
    setNow(Date.now());
  }, []);

  /** The payment finished here (Whop's modal): kept as Whop's succeeded return keeps it. */
  const markPaid = useCallback(() => {
    const store = browserStorage("local");
    answer(paidPatch(store ? readAnswers(store) : {}, latest.current.audience, Date.now()));
  }, [answer]);

  /** Reads the facts again. A 503 or no answer is asked again after a short wait; then the facts stay as they were
   *  (never "nothing"). A 401 (signed out) keeps them too: the build's own 401 makes the session again. One read
   *  at a time: a call while one runs waits for it. */
  const refresh = useCallback((): Promise<void> => {
    reading.current ??= (async () => {
      for (let attempt = 0; ; attempt += 1) {
        const res = await fetch("/api/funnel/state", { cache: "no-store" }).catch(() => null);
        if (res?.ok) {
          const next = (await res.json().catch(() => null)) as ServerFacts | null;
          if (next) keep(next);
          else console.warn("[funnel] facts unreadable; keeping the last ones");
          break;
        }
        const again = res === null || res.status === 503;
        if (again && attempt < FACTS_RETRY_MS.length) {
          await wait(FACTS_RETRY_MS[attempt]!);
          continue;
        }
        console.warn("[funnel] facts not read again; keeping the last ones", res?.status ?? "network");
        break;
      }
      setNow(Date.now());
    })().finally(() => {
      reading.current = null;
    });
    return reading.current;
  }, [keep]);

  const markPayFirst = useCallback(() => setPayFirst(true), []);

  /**
   * The build was refused for want of a session (a 401: the anonymous session's cookie is gone, or its user was
   * reaped). The refused session is dropped here, a new anonymous one made, and the kept answers move to it. False
   * when none could be made, and always for a signed-in account: it is never swapped for an anonymous one.
   */
  const renewSession = useCallback(async (): Promise<boolean> => {
    if (!latest.current.anonymous) return false;
    // `ensureAnonymousSession` reuses any session it finds, the refused one included.
    const { error } = await createClient().auth.signOut({ scope: "local" });
    if (error) console.warn("[funnel] refused session not dropped", error);
    const session = await ensureAnonymousSession();
    if (!session.ok) {
      console.error("[funnel] anonymous session not made again", session.error);
      return false;
    }
    keep({ ...latest.current, userId: session.userId, anonymous: true });
    const store = browserStorage("local");
    if (store) {
      const moved = { ...readAnswers(store), userId: session.userId };
      clearAnswers(store);
      setAnswers(writeAnswers(store, moved));
    } else setAnswers((a) => ({ ...a, userId: session.userId }));
    return true;
  }, [keep]);

  const shown: ServerFacts = payFirst ? { ...facts, freeBuild: "pay-first" } : facts;
  const view: FunnelView | null = answers ? funnelStep({ ...shown, answers, returned, now }) : null;
  return { facts: shown, answers, view, answer, markPaid, refresh, markPayFirst, renewSession };
}
