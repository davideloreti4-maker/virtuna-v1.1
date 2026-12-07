"use client";

import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";

import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { answersFor, clearAnswers, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { funnelAudienceOf, funnelStep, type FunnelAnswers, type FunnelStage, type FunnelView, type WhopStatus } from "@/lib/funnel-next/step";
import { FACTS_READ_TIMEOUT_MS, timeoutSignal } from "@/lib/funnel-next/timeout-signal";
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
  // The stage Whop's failed or canceled return was first shown on: its notice is said there once.
  const [noticeOn, setNoticeOn] = useState<FunnelStage | null>(null);
  // The build route answered 402: whatever the facts say next (a peek that fails open), this visitor pays first.
  const [payFirst, setPayFirst] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // The facts every write and read-again starts from (state lags a render behind a callback).
  const latest = useRef(first);
  // The answers as last rendered, for the session's guard (a buyer's session is never dropped).
  const kept = useRef<FunnelAnswers | null>(null);
  const reading = useRef<Promise<ServerFacts> | null>(null);

  useEffect(() => {
    kept.current = answers;
  }, [answers]);

  const keep = useCallback((next: ServerFacts) => {
    latest.current = next;
    setFacts(next);
  }, []);

  // Once per user (a new server payload for the same user never runs it again, so answers `renewSession` moved stay).
  useEffect(() => {
    const userId = first.userId;
    const store = browserStorage("local");
    const read = store ? readAnswers(store) : {};
    let mine = answersFor(read, userId);
    if (store && mine !== read) clearAnswers(store);
    const back = whopReturnOf(new URLSearchParams(window.location.search));
    if (back.status === "succeeded") {
      const patch = { ...paidPatch(mine, latest.current.audience, Date.now()), userId };
      mine = store ? writeAnswers(store, patch) : { ...mine, ...patch };
    }
    // The kept answers live in this browser only: read once mounted (the server draws no card).
    setAnswers(mine);
    if (back.status) {
      setReturned(back.status);
      window.history.replaceState(null, "", addressWithoutReturn(new URL(window.location.href)));
    }
  }, [first.userId]);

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

  /** Reads the facts again, and answers the facts as they stand after it. A 503 or no answer (none within
   *  `FACTS_READ_TIMEOUT_MS` included) is asked again after a short wait; then the facts stay as they were (never
   *  "nothing"). A 401 (signed out) keeps them too: the build's own 401 makes the session again. One read at a time: a
   *  call while one runs waits for it. */
  const refresh = useCallback((): Promise<ServerFacts> => {
    reading.current ??= (async () => {
      for (let attempt = 0; ; attempt += 1) {
        const res = await fetch("/api/funnel/state", { cache: "no-store", signal: timeoutSignal(FACTS_READ_TIMEOUT_MS) }).catch(() => null);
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
      return latest.current;
    })().finally(() => {
      reading.current = null;
    });
    return reading.current;
  }, [keep]);

  const markPayFirst = useCallback(() => setPayFirst(true), []);

  /**
   * The build was refused for want of a session (a 401). The calibrate route answers 401 on ANY `getUser()` failure,
   * a passing auth hiccup included, so the session is never dropped on a guess. True when the build may be sent
   * again (the session refreshed, or a new one made); false shows the build-failed card.
   * - A buyer (a plan, or a payment kept here or by another tab) keeps their session whatever happens: the $1 plan
   *   lives on that anonymous user and nothing could move it to a new one. Not even refreshed: auth-js's
   *   `_callRefreshToken` itself removes the local session when a refresh fails with an error it does not retry. A
   *   signed-in account is never touched either.
   * - Otherwise the session is refreshed: a session from it is the same user, and the build goes again.
   * - Only a session the sign-in service refuses (a 4xx other than 429), or none at all (the cookie is gone), as
   *   `creator.ts` reads it, is dropped here and a new anonymous one made; the kept answers move to it.
   * - The service unreachable, failing or busy (a network error, a 5xx, a 429): false, and this code leaves the
   *   session alone. auth-js may already have removed it (it keeps it only for a network error and a 502, 503 or
   *   504; a 500 or a 429 drops it): the next Try again then finds none and makes a new one. No plan is at stake
   *   here, since a buyer never reaches the refresh.
   */
  const renewSession = useCallback(async (): Promise<boolean> => {
    const store = browserStorage("local");
    const paid = kept.current?.paidAt !== undefined || (store !== null && readAnswers(store).paidAt !== undefined);
    if (!latest.current.anonymous || latest.current.hasPlan || paid) return false;
    const auth = createClient().auth;
    const refreshed = await auth.refreshSession();
    if (refreshed.data.session) return true;
    const e = refreshed.error;
    const refused = isAuthSessionMissingError(e) || (isAuthApiError(e) && e.status < 500 && e.status !== 429);
    if (!refused) {
      console.error("[funnel] session not refreshed; keeping it", e);
      return false;
    }
    // `ensureAnonymousSession` reuses any session it finds, the refused one included.
    const { error } = await auth.signOut({ scope: "local" });
    if (error) console.warn("[funnel] refused session not dropped", error);
    const session = await ensureAnonymousSession();
    if (!session.ok) {
      console.error("[funnel] anonymous session not made again", session.error);
      return false;
    }
    keep({ ...latest.current, userId: session.userId, anonymous: true });
    if (store) {
      const moved = { ...readAnswers(store), userId: session.userId };
      clearAnswers(store);
      setAnswers(writeAnswers(store, moved));
    } else setAnswers((a) => ({ ...a, userId: session.userId }));
    return true;
  }, [keep]);

  /** A new checkout opens: the last one's failure is no longer news. */
  const dismissNotice = useCallback(() => setReturned((r) => (r === "succeeded" ? r : null)), []);

  const shown: ServerFacts = payFirst ? { ...facts, freeBuild: "pay-first" } : facts;
  const view: FunnelView | null = answers ? funnelStep({ ...shown, answers, returned, now }) : null;
  // Whop's failed or canceled return is said once, on the stage it was first shown on: a later stage drops it for
  // good. State adjusted while rendering (React re-renders at once, before anything is committed).
  if (view?.notice && noticeOn === null) setNoticeOn(view.stage);
  if (view?.notice && noticeOn !== null && view.stage !== noticeOn) setReturned(null);
  return { facts: shown, answers, view, now, returned, answer, markPaid, refresh, markPayFirst, renewSession, dismissNotice };
}
