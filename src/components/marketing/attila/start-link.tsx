"use client";

import { useSyncExternalStore, type ComponentPropsWithoutRef } from "react";

import { track } from "@/lib/analytics/funnel-events";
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

const VARIANT = {
  ink: styles.inkBtn,
  cream: styles.creamBtn,
  /** The yearly card's outlined button. */
  line: styles.lineBtn,
  header: styles.headerBtn,
  float: cn(styles.inkBtn, styles.float),
} as const;
const stay = () => () => {};

type StartLinkProps = {
  variant: keyof typeof VARIANT;
  /** A plan card's: the plan it starts, whether yearly, and its words ("Start for $1", "Get the year"). */
  plan?: LandingPlanId;
  annual?: boolean;
  label?: string;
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
 * `data-price-card`). The header's button and the floating one itself do not count.
 */
export function StartLink({ className, variant, plan, annual, label, onClick, ...rest }: StartLinkProps) {
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  /* `landing_start` for a visitor's click (not for "Open Attila"): which button, and the plan a card names */
  const count: typeof onClick = (e) => {
    onClick?.(e);
    if (signedIn) return;
    track("landing_start", { where: plan ? "plan" : variant === "ink" || variant === "cream" || variant === "line" ? "main" : variant, ...(plan ? { plan } : {}), ...(annual ? { cycle: "annual" } : {}) });
  };
  const words = signedIn ? WORDS.action.open : (label ?? priceWords().headerAction);
  const main = variant === "ink" || variant === "cream" || variant === "line";
  return (
    <a
      {...rest}
      href={signedIn ? "/home" : startHref(plan, annual)}
      className={cn(styles.btn, VARIANT[variant], className)}
      data-start-main={main ? "" : undefined}
      onClick={count}
    >
      <ActionWords words={words} arrow={variant !== "header"} />
    </a>
  );
}
