"use client";

import { useEffect, useId, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import { track } from "@/lib/analytics/funnel-events";
import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { answersFor, clearAnswers, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { linkPlatformOf, readHandle } from "@/lib/funnel-next/handle";
import { goTo } from "@/lib/funnel-next/navigate";
import { INSTAGRAM_IN_FUNNEL } from "@/lib/funnel-next/platforms";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { useFunnelOn } from "@/lib/funnel-next/use-funnel-on";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { cn } from "@/lib/utils";

import f from "./handle-field.module.css";
import styles from "./landing.module.css";
import { hasSessionCookie, StartLink } from "./start-link";

const w = FUNNEL_WORDS.field;
const stay = () => () => {};

/**
 * What the server said about a signed-in visitor: not asked yet, their facts, signed out (401: no session, or a token
 * the sign-in service refused), or no answer.
 */
type Known = "asking" | ServerFacts | "signed-out" | "unavailable";
type Answer = Exclude<Known, "asking">;

/** How long the facts read may take before it counts as no answer (the button waits for it). */
const STATE_TIMEOUT_MS = 5_000;

/**
 * GET /api/funnel/state. Its 503 (a read the facts need failed, or the sign-in service did), any other refusal, no
 * answer at all and no answer within `STATE_TIMEOUT_MS` are "unavailable", never "nothing": the visitor may be a
 * member with a plan, or one who started and should go back.
 */
async function askServer(): Promise<Answer> {
  let res: Response;
  try {
    res = await fetch("/api/funnel/state", { cache: "no-store", signal: AbortSignal.timeout(STATE_TIMEOUT_MS) });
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

/** Back or Forward brought the visitor here (the Navigation Timing entry); no entry counts as a fresh visit. */
function cameBack(): boolean {
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return entry?.type === "back_forward";
}

/**
 * A visitor without a plan (anonymous or signed in) who already started, a handle kept for them, goes back to their
 * card (spec §1 "Resume"), on a fresh visit or a reload. Not when Back or Forward brought them here: they left the
 * funnel on purpose, and sending them on again would make Back a loop. Their answers stay; a submit then starts from
 * what they typed.
 */
function resumes(facts: ServerFacts): boolean {
  if (isMember(facts) || cameBack()) return false;
  const store = browserStorage("local");
  return store !== null && answersFor(readAnswers(store), facts.userId).handle !== undefined;
}

/* The hero's field and the close's are two instances on one page: they share the mount read (one request, as
   `ensureAnonymousSession` shares its sign-in) and send the visitor on once. */
let mountRead: Promise<Answer> | null = null;
let leaving = false;

function readOnMount(): Promise<Answer> {
  mountRead ??= askServer().finally(() => {
    mountRead = null;
  });
  return mountRead;
}

function leave(href: string): void {
  if (leaving) return;
  leaving = true;
  goTo(href);
}

/** Tests only: the module's shared read and "already leaving". */
export function __resetHandleField(): void {
  mountRead = null;
  leaving = false;
}

/**
 * The funnel's field (spec 2026-12-07 handle-first, §1 screen 1), owned by the funnel and placed by the landing
 * session in the hero and the close as a drop-in for `StartLink`. Funnel off or not previewed: `off`, else
 * today's `StartLink`. On: the platform switch (TikTok first; Instagram once parity ships; a pasted profile link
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
  // and let it navigate again. Nothing navigates by itself (the mount read does not run again).
  useEffect(() => {
    const shown = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      leaving = false;
      setBusy(false);
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  const fill = variant === "ink" ? styles.inkBtn : styles.creamBtn;
  if (typeof known === "object" && isMember(known)) {
    return (
      <a href="/home" className={cn(styles.btn, fill, className)} data-start-main="">
        {w.open}
      </a>
    );
  }

  // A signed-in visitor's button waits for the server's answer: a submit before it must not make a session.
  const asking = signedIn && known === "asking";
  const stop = (said: string | null) => {
    setLine(said);
    setBusy(false);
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
        if (resumes(answer)) return leave(FUNNEL_ENTRY);
        // the next render says "Open Attila"
        if (isMember(answer)) return stop(null);
      }
    }
    track("landing_start", { where, handle: true });
    let userId = typeof answer === "object" ? answer.userId : undefined;
    if (!userId) {
      const session = await ensureAnonymousSession();
      if (!session.ok) {
        console.error("[funnel] anonymous session failed", session.error);
        return stop(w.noSession);
      }
      userId = session.userId;
    }
    const store = browserStorage("local");
    if (store) {
      clearAnswers(store);
      writeAnswers(store, { userId, handle: ref.handle, platform: ref.platform });
    }
    leave(FUNNEL_ENTRY);
  };

  return (
    <form className={cn(f.wrap, className)} onSubmit={(e) => void submit(e)} data-handle-field={where} noValidate>
      {INSTAGRAM_IN_FUNNEL && (
        <div className={f.switch} role="group" aria-label={w.platform}>
          {(["tiktok", "instagram"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={platform === p} onClick={() => setPlatform(p)}>
              {p === "tiktok" ? w.tiktok : w.instagram}
            </button>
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
        {/* When hero v2 is on main, render these words with its `ActionWords` (start-link.tsx); until then plain. */}
        <button type="submit" disabled={busy || asking} className={cn(styles.btn, fill)} data-start-main="">
          {w.go}
        </button>
      </div>
      {/* always on the page, empty until needed: a live region added with its words may not be announced */}
      <p id={lineId} role="status" className={f.line}>
        {line}
      </p>
      <a href="/login" className={f.under}>
        {w.alreadyPaid}
      </a>
    </form>
  );
}
