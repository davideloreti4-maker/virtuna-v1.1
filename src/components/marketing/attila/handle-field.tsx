"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import { track } from "@/lib/analytics/funnel-events";
import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { answersFor, clearAnswers, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { linkPlatformOf, readHandle } from "@/lib/funnel-next/handle";
import { goTo } from "@/lib/funnel-next/navigate";
import { INSTAGRAM_IN_FUNNEL } from "@/lib/funnel-next/platforms";
import { PLAN_MOVE_READY, RESTORE_SIGN_IN } from "@/lib/funnel-next/restore";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FACTS_READ_TIMEOUT_MS, timeoutSignal } from "@/lib/funnel-next/timeout-signal";
import { useFunnelOn } from "@/lib/funnel-next/use-funnel-on";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import f from "./handle-field.module.css";
import styles from "./landing.module.css";
import { ActionWords, hasSessionCookie, StartLink } from "./start-link";

const w = FUNNEL_WORDS.field;
const stay = () => () => {};

/**
 * What the server said about a signed-in visitor: not asked yet, their facts, signed out (401: no session, or a token
 * the sign-in service refused), or no answer.
 */
type Known = "asking" | ServerFacts | "signed-out" | "unavailable";
type Answer = Exclude<Known, "asking">;

/** A navigation this page started that has not taken it away after this long was stopped (Stop, Esc, a load that
 *  failed): a page-load resume may go again, and a submit's button is freed. Long enough for a slow phone to start
 *  the next page. */
const LEAVE_STALE_MS = 5_000;

/**
 * GET /api/funnel/state. Its 503 (a read the facts need failed, or the sign-in service did), any other refusal, no
 * answer at all and no answer within `FACTS_READ_TIMEOUT_MS` (the button waits for it) are "unavailable", never
 * "nothing": the visitor may be a member with a plan, or one who started and should go back.
 */
async function askServer(): Promise<Answer> {
  let res: Response;
  try {
    res = await fetch("/api/funnel/state", { cache: "no-store", signal: timeoutSignal(FACTS_READ_TIMEOUT_MS) });
  } catch (e) {
    console.warn("[funnel] state unreachable", e);
    return "unavailable";
  }
  if (res.status === 401) return "signed-out";
  if (!res.ok) {
    console.warn("[funnel] state unavailable", res.status);
    return "unavailable";
  }
  try {
    return (await res.json()) as ServerFacts;
  } catch (e) {
    console.warn("[funnel] state unreadable", e);
    return "unavailable";
  }
}

/** Signed in with a plan: "Open Attila", never the field (owner ruling). */
const isMember = (facts: ServerFacts) => !facts.anonymous && facts.hasPlan;

/* This page's life, shared by the hero's field and the close's (two instances on one page). */
/** The mount read in flight: one request for both fields, as `ensureAnonymousSession` shares its sign-in. */
let mountRead: Promise<Answer> | null = null;
/** When this page last sent the visitor on (ms): the two fields' page-load reads resume once, not twice. */
let leftAt = -Infinity;
/** Shown again from the back/forward cache. A restore makes no new navigation entry (it still says "navigate"). */
let restored = false;
/** This page's own submit ran (and counted its `landing_start`, once per page). Its sign-in writes the session
 *  cookie, which makes the field read the facts on its next render (a bfcache restore, a stopped navigation): they
 *  say "started", and must not send the visitor on. */
let submitted = false;

/** Back or Forward brought the visitor here: the Navigation Timing entry, or a bfcache restore. No entry counts as a
 *  fresh visit. */
function cameBack(): boolean {
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return restored || entry?.type === "back_forward";
}

/**
 * A visitor without a plan (anonymous or signed in) who already started, a handle kept for them, goes back to their
 * card (spec §1 "Resume"), on a fresh visit or a reload. Not when Back or Forward brought them here (they left the
 * funnel on purpose, and sending them on again would make Back a loop), and never after this page's own submit.
 * Their answers stay; a submit then starts from what they typed.
 */
function resumes(facts: ServerFacts): boolean {
  if (isMember(facts) || cameBack() || submitted) return false;
  const store = browserStorage("local");
  return store !== null && answersFor(readAnswers(store), facts.userId).handle !== undefined;
}

function readOnMount(): Promise<Answer> {
  if (!mountRead) {
    const read: Promise<Answer> = askServer().finally(() => {
      if (mountRead === read) mountRead = null;
    });
    mountRead = read;
  }
  return mountRead;
}

/** Sends the visitor on. A page-load resume goes once per `LEAVE_STALE_MS` (the hero's field and the close's both
 *  read on load); a visitor's own submit always goes. */
function leave(href: string, asked = false): void {
  if (!asked && Date.now() - leftAt < LEAVE_STALE_MS) return;
  leftAt = Date.now();
  goTo(href);
}

/** Tests only: this page's life starts again. */
export function __resetHandleField(): void {
  mountRead = null;
  leftAt = -Infinity;
  restored = false;
  submitted = false;
}

/**
 * The funnel's field (spec 2026-12-07 handle-first, §1 screen 1), owned by the funnel and placed by the landing
 * session in the hero and the close as a drop-in for `StartLink`. Funnel off or not previewed: `off`, else
 * today's `StartLink`. On: the platform switch (TikTok first, then Instagram; a pasted profile link
 * sets it), "@yourhandle", "Build my audience, free", "Already paid? Sign in". A member with a plan gets
 * "Open Attila"; a visitor without a plan who already started goes back to their card. The anonymous session is
 * made on submit only (crawlers and prefetching mint nobody). The field's type is 16.5 px (`.handleField`):
 * under 16 px iOS zooms on focus.
 */
export function HandleField({
  variant,
  where,
  className,
  off,
}: {
  variant: "ink" | "cream";
  where: "hero" | "close";
  className?: string;
  off?: ReactNode;
}) {
  const on = useFunnelOn() === true;
  if (!on) return <>{off ?? <StartLink variant={variant} className={className} />}</>;
  return <Field variant={variant} where={where} className={className} />;
}

function Field({ variant, where, className }: { variant: "ink" | "cream"; where: "hero" | "close"; className?: string }) {
  const id = useId();
  const lineId = useId();
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const [known, setKnown] = useState<Known>("asking");
  const [platform, setPlatform] = useState<FunnelPlatform>("tiktok");
  const [value, setValue] = useState("");
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Frees the button if this field's navigation never took the page away (Stop, Esc). A timer, not state: a render
  // while navigating would read the facts for nothing.
  const unstick = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Signed in (a member, a signed-in visitor without a plan, or an anonymous one from an earlier visit): who, and
  // whether they already started.
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void readOnMount().then((answer) => {
      if (!live) return;
      setKnown(answer);
      if (typeof answer === "object" && resumes(answer)) leave(FUNNEL_ENTRY);
    });
    return () => {
      live = false;
    };
  }, [signedIn]);

  // Shown again from the back/forward cache, the page comes back as it was left, mid-navigation: free the button
  // and let it navigate again. Nothing navigates by itself (`restored`: no resume).
  useEffect(() => {
    const shown = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      restored = true;
      leftAt = -Infinity;
      clearTimeout(unstick.current);
      setBusy(false);
    };
    window.addEventListener("pageshow", shown);
    return () => {
      window.removeEventListener("pageshow", shown);
      clearTimeout(unstick.current);
    };
  }, []);

  // A member has a session cookie (the facts are read only then), so StartLink says "Open Attila" to /home.
  if (typeof known === "object" && isMember(known)) return <StartLink variant={variant} className={className} />;

  // A signed-in visitor's button waits for the server's answer: a submit before it must not make a session.
  const asking = signedIn && known === "asking";
  const stop = (said: string | null) => {
    setLine(said);
    setBusy(false);
  };
  /** The submit's way on: the button stays busy while the page goes, and comes back if it never does. */
  const go = () => {
    leave(FUNNEL_ENTRY, true);
    unstick.current = setTimeout(() => setBusy(false), LEAVE_STALE_MS);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || asking) return;
    const ref = readHandle(value, platform);
    if (!ref || (ref.platform === "instagram" && !INSTAGRAM_IN_FUNNEL)) {
      setLine(w.invalid);
      return;
    }
    setBusy(true);
    setLine(null);
    let answer = known;
    if (signedIn && answer === "unavailable") {
      // No answer is "ask again", never "nothing": nothing is cleared and no session made until the server answers.
      answer = await askServer();
      setKnown(answer);
      if (answer === "unavailable") return stop(w.noSession);
      if (typeof answer === "object") {
        if (resumes(answer)) return go();
        // the next render says "Open Attila"
        if (isMember(answer)) return stop(null);
      }
    }
    if (!submitted) track("landing_start", { where, handle: true });
    submitted = true;
    let userId = typeof answer === "object" ? answer.userId : undefined;
    if (!userId) {
      if (signedIn && answer === "signed-out") {
        // The server refused this browser's session (a reaped anonymous user, a bad token). Drop it here first:
        // `ensureAnonymousSession` reuses any session it finds. The sign-out keeps it when its call fails (not a 4xx).
        const { error } = await createClient().auth.signOut({ scope: "local" });
        if (error && hasSessionCookie(document.cookie)) {
          console.error("[funnel] refused session not dropped", error);
          return stop(w.noSession);
        }
        if (error) console.warn("[funnel] sign-out call failed, the refused session is gone anyway", error);
      }
      const session = await ensureAnonymousSession();
      if (!session.ok) {
        console.error("[funnel] anonymous session failed", session.error);
        return stop(w.noSession);
      }
      userId = session.userId;
    }
    const store = browserStorage("local");
    if (store) {
      // A payment kept for this user stays (a buyer back here from "Use a different handle" is still a buyer, and
      // still saves first); everything else starts from the handle typed.
      const { paidAt } = answersFor(readAnswers(store), userId);
      clearAnswers(store);
      writeAnswers(store, { userId, handle: ref.handle, platform: ref.platform, paidAt });
    }
    go();
  };

  return (
    <form className={cn(f.wrap, className)} onSubmit={(e) => void submit(e)} data-handle-field={where} noValidate>
      {INSTAGRAM_IN_FUNNEL && (
        // One of two: native radios (the arrow keys move the choice, one tab stop), drawn as the pill.
        <div className={f.switch} role="radiogroup" aria-label={w.platform}>
          {(["tiktok", "instagram"] as const).map((p) => (
            <label key={p}>
              <input
                type="radio"
                name={`${id}-platform`}
                value={p}
                checked={platform === p}
                onChange={() => setPlatform(p)}
                className={styles.vh}
              />
              <span>{p === "tiktok" ? w.tiktok : w.instagram}</span>
            </label>
          ))}
        </div>
      )}
      <div className={styles.handle}>
        <label htmlFor={id} className={styles.vh}>
          {w.label}
        </label>
        <span className={styles.handleField}>
          <span aria-hidden="true">{w.at}</span>
          <input
            id={id}
            name="handle"
            type="text"
            inputMode="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={120}
            placeholder={w.placeholder}
            aria-describedby={line ? lineId : undefined}
            aria-invalid={line === w.invalid || undefined}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setLine(null);
              const site = linkPlatformOf(e.target.value);
              if (site && (site === "tiktok" || INSTAGRAM_IN_FUNNEL)) setPlatform(site);
            }}
          />
        </span>
        <button
          type="submit"
          disabled={busy || asking}
          className={cn(styles.btn, variant === "ink" ? styles.inkBtn : styles.creamBtn)}
          data-start-main=""
        >
          <ActionWords words={w.go} />
        </button>
      </div>
      {/* always on the page, empty until needed: a live region added with its words may not be announced */}
      <p id={lineId} role="status" className={f.line}>
        {line}
      </p>
      {/* The plan move ships off until the buyer email lands: until then the plain sign-in page. */}
      <a href={PLAN_MOVE_READY ? RESTORE_SIGN_IN : "/login"} className={f.under}>
        {w.alreadyPaid}
      </a>
    </form>
  );
}
