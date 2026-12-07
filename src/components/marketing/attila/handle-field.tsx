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

/** What the server said about a signed-in visitor: not asked yet, their facts, no live session (401), or no answer. */
type Known = "asking" | ServerFacts | "signed-out" | "unavailable";

/**
 * GET /api/funnel/state. Its 503 (a read the facts need failed), any other refusal and no answer at all are
 * "unavailable", never "nothing": the visitor may be a member with a plan, or one who started and should go back.
 */
async function askServer(): Promise<Exclude<Known, "asking">> {
  let res: Response;
  try {
    res = await fetch("/api/funnel/state", { cache: "no-store" });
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

/** An anonymous visitor who already started (a handle kept for them) goes back to their card (spec §1 "Resume"). */
function resumes(facts: ServerFacts): boolean {
  if (!facts.anonymous) return false;
  const store = browserStorage("local");
  return store !== null && answersFor(readAnswers(store), facts.userId).handle !== undefined;
}

/**
 * The funnel's field (spec 2026-12-07 handle-first, §1 screen 1), owned by the funnel and placed by the landing
 * session in the hero and the close as a drop-in for `StartLink`. Funnel off or not previewed: `off`, else
 * today's `StartLink`. On: the platform switch (TikTok first; Instagram once parity ships; a pasted profile link
 * sets it), "@yourhandle", "Build my audience, free", "Already paid? Sign in". A member with a plan gets
 * "Open Attila"; an anonymous visitor who already started goes back to their card. The anonymous session is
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
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const [known, setKnown] = useState<Known>("asking");
  const [platform, setPlatform] = useState<FunnelPlatform>("tiktok");
  const [value, setValue] = useState("");
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Signed in (a member, or an anonymous visitor from an earlier visit): who, and whether they already started.
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void askServer().then((answer) => {
      if (!live) return;
      setKnown(answer);
      if (typeof answer === "object" && resumes(answer)) goTo(FUNNEL_ENTRY);
    });
    return () => {
      live = false;
    };
  }, [signedIn]);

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
        if (resumes(answer)) return goTo(FUNNEL_ENTRY);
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
    goTo(FUNNEL_ENTRY);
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
      {line && (
        <p role="status" className={f.line}>
          {line}
        </p>
      )}
      <a href="/login" className={f.under}>
        {w.alreadyPaid}
      </a>
    </form>
  );
}
