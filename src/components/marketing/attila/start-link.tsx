"use client";

import { parseCookieHeader, stringFromBase64URL } from "@supabase/ssr";
import { useSyncExternalStore, type ComponentPropsWithoutRef } from "react";

import { track } from "@/lib/analytics/funnel-events";
import { useFunnelOn } from "@/lib/funnel-next/use-funnel-on";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { writePickedPlan } from "@/lib/paywall/picked-plan";
import { TRIAL } from "@/lib/pricing";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords, startHref, type LandingPlanId } from "./price-words";
import { WORDS } from "./words";

/**
 * Supabase's session cookie: `sb-<project>-auth-token`, or the same split in chunks (`….0`, `….1`) when it is
 * long. Not its PKCE helper (`…-auth-token-code-verifier`), which exists before anyone is signed in.
 */
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;\s]+-auth-token(?:\.\d+)?=/;

/** True when the cookie string holds a signed-in session. */
export function hasSessionCookie(cookie: string): boolean {
  return SESSION_COOKIE.test(cookie);
}

/** A session cookie's name, whole or a chunk's (`….0`); group 1 is the whole one's. */
const SESSION_NAME = /^(sb-[^=;\s]+-auth-token)(?:\.\d+)?$/;
const BASE64 = "base64-";

/**
 * The session's value as @supabase/ssr keeps it: the cookie whole, or its chunks joined in order (its own reader,
 * `storage.getItem`, is async). Its parser and its decoder are the library's.
 */
function sessionValue(cookie: string): string | null {
  const jar = new Map(parseCookieHeader(cookie).map(({ name, value }) => [name, value ?? ""]));
  for (const name of jar.keys()) {
    const key = SESSION_NAME.exec(name)?.[1];
    if (!key) continue;
    const whole = jar.get(key);
    if (whole) return whole;
    let joined = "";
    for (let i = 0; jar.has(`${key}.${i}`); i++) joined += jar.get(`${key}.${i}`);
    return joined || null;
  }
  return null;
}

/**
 * True when the cookie string holds an anonymous session (`is_anonymous`: a funnel visitor, handle-field.tsx), read
 * from the cookie with no network call. A session that cannot be read counts as a real one, as before.
 */
function isAnonymousSession(cookie: string): boolean {
  const raw = sessionValue(cookie);
  if (!raw) return false;
  try {
    const json = raw.startsWith(BASE64) ? stringFromBase64URL(raw.slice(BASE64.length)) : raw;
    return (JSON.parse(json) as { user?: { is_anonymous?: unknown } } | null)?.user?.is_anonymous === true;
  } catch {
    return false; // not a session this page can read: a real one, as before
  }
}

/** Signed in as a real user (an anonymous session is a visitor). */
const signedInNow = () => hasSessionCookie(document.cookie) && !isAnonymousSession(document.cookie);

/** The hero's @ field (handle-field.tsx), where every start button leads with the funnel on. */
export const START_FIELD_ID = "start";

/** Brings the hero's @ field into view and puts the cursor in it; false when the page has none. */
function toField(): boolean {
  const field = document.getElementById(START_FIELD_ID);
  if (!field) return false;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  field.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
  field.querySelector("input")?.focus({ preventScroll: true });
  return true;
}

const VARIANT = {
  ink: styles.inkBtn,
  cream: styles.creamBtn,
  /** The yearly card's outlined button. */
  line: styles.lineBtn,
  float: cn(styles.inkBtn, styles.float),
  /** The bar over the header (top-bar.tsx): words in a line, not a button; the whole bar is its target. */
  bar: styles.barLink,
} as const;
const stay = () => () => {};

type StartLinkProps = {
  variant: keyof typeof VARIANT;
  /** A plan card's: the plan it starts, whether yearly, and its words ("Start for $1", "Get the year"). */
  plan?: LandingPlanId;
  annual?: boolean;
  label?: string;
  /** a second, smaller line under the words, inside the button (a plan card's "Cancel anytime"); not when signed in */
  sub?: string;
} & Omit<ComponentPropsWithoutRef<"a">, "href" | "children">;

/**
 * An action's words with the price set apart (VolumeReel's "for **$99**") and the arrow after them. The words stay one
 * string (price-words.ts); the price is found in them, so a label without it ("Get the year", "Open Attila") is said as
 * it is. The arrow is drawn, never said: the button's name is its words.
 */
export function ActionWords({ words, arrow = true }: { words: string; arrow?: boolean }) {
  const at = words.lastIndexOf(TRIAL.price);
  return (
    <>
      <span>
        {at < 0 ? (
          words
        ) : (
          <>
            {words.slice(0, at)}
            <b className={styles.price}>{TRIAL.price}</b>
            {words.slice(at + TRIAL.price.length)}
          </>
        )}
      </span>
      {arrow ? (
        <svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </>
  );
}

/**
 * The page's one action, in the price's words ("Start for $1"): a plain link to /start, so it works before any script
 * has loaded. Once the page runs, a visitor who is already signed in gets "Open Attila" to the app instead (the server
 * always renders /start). The hero and the close put a handle field beside it (handle-start.tsx).
 *
 * A plan card's button names its plan: `/start?plan=pro`, or `…&cycle=annual` for the year. /start keeps the pick
 * (lib/paywall/picked-plan.ts) and the paywall checks out that plan. Signed in, it too opens the app.
 *
 * The page's main buttons (ink: the hero, the paper plan cards; cream: the ink plan card, the close) carry
 * `data-start-main`; the floating button (float-start.tsx) hides while one is on screen (and over every plan card,
 * `data-price-card`). The floating one itself does not count.
 *
 * Signed in means as a real user: an anonymous session (a funnel visitor's) is a visitor. With the funnel on, /start
 * only sends a visitor back here, so a visitor's button leads to the hero's @ field instead (`#start`): the page brings
 * it into view and puts the cursor in it, in the same words. A plan card's button first keeps its pick where /start
 * keeps it (lib/paywall/picked-plan.ts), which the funnel's checkout reads; the other buttons keep none, so they never
 * overwrite a card's pick.
 */
export function StartLink({ className, variant, plan, annual, label, sub, onClick, ...rest }: StartLinkProps) {
  const signedIn = useSyncExternalStore(stay, signedInNow, () => false);
  const toStart = useFunnelOn() === true && !signedIn;
  /* `landing_start` for a visitor's click (not for "Open Attila"): which button, and the plan a card names */
  const count: typeof onClick = (e) => {
    onClick?.(e);
    if (signedIn) return;
    track("landing_start", { where: plan ? "plan" : variant === "ink" || variant === "cream" || variant === "line" ? "main" : variant, ...(plan ? { plan } : {}), ...(annual ? { cycle: "annual" } : {}) });
    if (!toStart) return;
    if (plan) writePickedPlan(browserStorage("local"), { plan, annual: annual === true });
    if (toField()) e.preventDefault();
  };
  const words = signedIn ? WORDS.action.open : (label ?? priceWords().headerAction);
  const main = variant === "ink" || variant === "cream" || variant === "line";
  const two = sub !== undefined && !signedIn;
  return (
    <a
      {...rest}
      href={signedIn ? "/home" : toStart ? `#${START_FIELD_ID}` : startHref(plan, annual)}
      className={cn(variant !== "bar" && styles.btn, VARIANT[variant], two && styles.btnTwo, className)}
      data-start-main={main ? "" : undefined}
      onClick={count}
    >
      {two ? (
        <>
          <span className={styles.btnLine}>
            <ActionWords words={words} />
          </span>{" "}
          {/* the space keeps the name two phrases ("Try Pro for $1 Cancel anytime"); a flex row draws none */}
          <small className={styles.btnSub}>{sub}</small>
        </>
      ) : (
        <ActionWords words={words} />
      )}
    </a>
  );
}
